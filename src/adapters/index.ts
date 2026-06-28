import { IStoreAdapter } from './IStoreAdapter';
import { AWSSecretsManagerAdapter } from './AWSSecretsManagerAdapter';
import { GCPSecretManagerAdapter } from './GCPSecretManagerAdapter';
import { HashiCorpVaultAdapter } from './HashiCorpVaultAdapter';
import { AzureKeyVaultAdapter } from './AzureKeyVaultAdapter';

const adapters: Map<string, IStoreAdapter> = new Map();

export function registerAdapter(name: string, adapter: IStoreAdapter): void {
  adapters.set(name, adapter);
}

export function getAdapter(name: string): IStoreAdapter {
  const adapter = adapters.get(name);
  if (!adapter) {
    throw new Error(`Unknown store adapter: ${name}. Available: ${listAdapterNames().join(', ')}`);
  }
  return adapter;
}

export function listAdapterNames(): string[] {
  return Array.from(adapters.keys());
}

export function listAdapters(): IStoreAdapter[] {
  return Array.from(adapters.values());
}

registerAdapter('aws-secrets-manager', new AWSSecretsManagerAdapter());
registerAdapter('gcp-secret-manager', new GCPSecretManagerAdapter());
registerAdapter('vault', new HashiCorpVaultAdapter());
registerAdapter('azure-key-vault', new AzureKeyVaultAdapter());
