import { IStoreAdapter, SecretEntry, PushResult, PullResult } from './IStoreAdapter';

export class AzureKeyVaultAdapter implements IStoreAdapter {
  readonly name = 'azure-key-vault';

  async push(secrets: SecretEntry[], config: any): Promise<PushResult> {
    const { SecretClient } = await import('@azure/keyvault-secrets');
    const { DefaultAzureCredential, ClientSecretCredential } = await import('@azure/identity');

    const vaultUrl = config.vaultUrl || `https://${config.vaultName}.vault.azure.net`;
    let credential;
    if (config.tenantId && config.clientId && config.clientSecret) {
      credential = new ClientSecretCredential(config.tenantId, config.clientId, config.clientSecret);
    } else {
      credential = new DefaultAzureCredential();
    }

    const client = new SecretClient(vaultUrl, credential);
    const errors: string[] = [];
    let pushedCount = 0;

    for (const secret of secrets) {
      try {
        await client.setSecret(secret.key, secret.value);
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
    const { SecretClient } = await import('@azure/keyvault-secrets');
    const { DefaultAzureCredential, ClientSecretCredential } = await import('@azure/identity');

    const vaultUrl = config.vaultUrl || `https://${config.vaultName}.vault.azure.net`;
    let credential;
    if (config.tenantId && config.clientId && config.clientSecret) {
      credential = new ClientSecretCredential(config.tenantId, config.clientId, config.clientSecret);
    } else {
      credential = new DefaultAzureCredential();
    }

    const client = new SecretClient(vaultUrl, credential);
    const errors: string[] = [];
    const secrets: SecretEntry[] = [];

    for (const key of keys) {
      try {
        const result = await client.getSecret(key);
        if (result.value) {
          secrets.push({ key, value: result.value });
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
      const { SecretClient } = await import('@azure/keyvault-secrets');
      const { DefaultAzureCredential } = await import('@azure/identity');
      const vaultUrl = config.vaultUrl || `https://${config.vaultName}.vault.azure.net`;
      const client = new SecretClient(vaultUrl, new DefaultAzureCredential());
      await client.listPropertiesOfSecrets().next();
      return true;
    } catch {
      return false;
    }
  }
}
