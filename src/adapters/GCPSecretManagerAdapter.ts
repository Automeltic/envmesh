import { IStoreAdapter, SecretEntry, PushResult, PullResult } from './IStoreAdapter';

export class GCPSecretManagerAdapter implements IStoreAdapter {
  readonly name = 'gcp-secret-manager';

  async push(secrets: SecretEntry[], config: any): Promise<PushResult> {
    const { SecretManagerServiceClient } = await import('@google-cloud/secret-manager');
    const client = new SecretManagerServiceClient({
      projectId: config.projectId,
    });

    const errors: string[] = [];
    let pushedCount = 0;
    const parent = `projects/${config.projectId}`;

    for (const secret of secrets) {
      try {
        const secretName = `${parent}/secrets/${secret.key}`;
        try {
          await client.accessSecretVersion({ name: `${secretName}/versions/latest` });
        } catch {
          await client.createSecret({
            parent,
            secretId: secret.key,
            secret: { replication: { automatic: {} } },
          });
        }
        await client.addSecretVersion({
          parent: secretName,
          payload: { data: Buffer.from(secret.value, 'utf8') },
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
    const { SecretManagerServiceClient } = await import('@google-cloud/secret-manager');
    const client = new SecretManagerServiceClient({ projectId: config.projectId });

    const errors: string[] = [];
    const secrets: SecretEntry[] = [];
    const parent = `projects/${config.projectId}`;

    for (const key of keys) {
      try {
        const [version] = await client.accessSecretVersion({
          name: `${parent}/secrets/${key}/versions/latest`,
        });
        if (version.payload?.data) {
          secrets.push({ key, value: version.payload.data.toString() });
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
      const { SecretManagerServiceClient } = await import('@google-cloud/secret-manager');
      const client = new SecretManagerServiceClient({ projectId: config.projectId });
      await client.listSecrets({ parent: `projects/${config.projectId}`, pageSize: 1 });
      return true;
    } catch {
      return false;
    }
  }
}
