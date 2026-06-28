import { IStoreAdapter, SecretEntry, PushResult, PullResult } from './IStoreAdapter';

export class AWSSecretsManagerAdapter implements IStoreAdapter {
  readonly name = 'aws-secrets-manager';

  async push(secrets: SecretEntry[], config: any): Promise<PushResult> {
    const { SecretsManagerClient, PutSecretValueCommand, CreateSecretCommand } = await import('@aws-sdk/client-secrets-manager');
    const client = new SecretsManagerClient({
      region: config.region || process.env.AWS_REGION || 'us-east-1',
      credentials: config.accessKeyId && config.secretAccessKey ? {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      } : undefined,
    });

    const errors: string[] = [];
    let pushedCount = 0;

    for (const secret of secrets) {
      try {
        try {
          await client.send(new PutSecretValueCommand({
            SecretId: secret.key,
            SecretString: secret.value,
          }));
        } catch (err: any) {
          if (err.name === 'ResourceNotFoundException') {
            await client.send(new CreateSecretCommand({
              Name: secret.key,
              SecretString: secret.value,
            }));
          } else {
            throw err;
          }
        }
        pushedCount++;
      } catch (err: any) {
        errors.push(`Failed to push ${secret.key}: ${err.message}`);
      }
    }

    client.destroy();
    return {
      success: errors.length === 0,
      pushedCount,
      store: this.name,
      timestamp: new Date().toISOString(),
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  async pull(keys: string[], config: any): Promise<PullResult> {
    const { SecretsManagerClient, GetSecretValueCommand } = await import('@aws-sdk/client-secrets-manager');
    const client = new SecretsManagerClient({
      region: config.region || process.env.AWS_REGION || 'us-east-1',
      credentials: config.accessKeyId && config.secretAccessKey ? {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      } : undefined,
    });

    const errors: string[] = [];
    const secrets: SecretEntry[] = [];

    for (const key of keys) {
      try {
        const response = await client.send(new GetSecretValueCommand({ SecretId: key }));
        if (response.SecretString) {
          secrets.push({ key, value: response.SecretString });
        }
      } catch (err: any) {
        errors.push(`Failed to pull ${key}: ${err.message}`);
      }
    }

    client.destroy();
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
      const { SecretsManagerClient, ListSecretsCommand } = await import('@aws-sdk/client-secrets-manager');
      const client = new SecretsManagerClient({
        region: config.region || process.env.AWS_REGION || 'us-east-1',
        credentials: config.accessKeyId && config.secretAccessKey ? {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        } : undefined,
      });
      await client.send(new ListSecretsCommand({ MaxResults: 1 }));
      client.destroy();
      return true;
    } catch {
      return false;
    }
  }
}
