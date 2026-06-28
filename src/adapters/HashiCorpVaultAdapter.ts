import { IStoreAdapter, SecretEntry, PushResult, PullResult } from './IStoreAdapter';

export class HashiCorpVaultAdapter implements IStoreAdapter {
  readonly name = 'vault';

  async push(secrets: SecretEntry[], config: any): Promise<PushResult> {
    const vault = await this.getClient(config);
    const mountPath = config.mountPath || 'secret';
    const basePath = config.basePath || 'envmesh';

    const errors: string[] = [];
    let pushedCount = 0;

    for (const secret of secrets) {
      try {
        await vault.write(`${mountPath}/${basePath}/${secret.key}`, {
          data: { value: secret.value },
        });
        pushedCount++;
      } catch (err: any) {
        errors.push(`Failed to push ${secret.key}: ${err.message}`);
      }
    }

    return {
      success: errors.length === 0,
      pushedCount,
      store: this.name,
      timestamp: new Date().toISOString(),
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  async pull(keys: string[], config: any): Promise<PullResult> {
    const vault = await this.getClient(config);
    const mountPath = config.mountPath || 'secret';
    const basePath = config.basePath || 'envmesh';

    const errors: string[] = [];
    const secrets: SecretEntry[] = [];

    for (const key of keys) {
      try {
        const result = await vault.read(`${mountPath}/${basePath}/${key}`);
        if (result?.data?.value) {
          secrets.push({ key, value: result.data.value });
        }
      } catch (err: any) {
        errors.push(`Failed to pull ${key}: ${err.message}`);
      }
    }

    return {
      success: errors.length === 0,
      pulledCount: secrets.length,
      store: this.name,
      timestamp: new Date().toISOString(),
      secrets,
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  async testConnection(config: any): Promise<boolean> {
    try {
      const vault = await this.getClient(config);
      await vault.status();
      return true;
    } catch {
      return false;
    }
  }

  private async getClient(config: any): Promise<any> {
    const vault = require('node-vault')({
      endpoint: config.endpoint || process.env.VAULT_ADDR || 'http://127.0.0.1:8200',
      token: config.token || process.env.VAULT_TOKEN,
    });
    return vault;
  }
}
