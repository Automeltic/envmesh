export interface SecretEntry {
  key: string;
  value: string;
}

export interface PushResult {
  success: boolean;
  pushedCount: number;
  store: string;
  timestamp: string;
  errors?: string[];
}

export interface PullResult {
  success: boolean;
  pulledCount: number;
  store: string;
  timestamp: string;
  secrets: SecretEntry[];
  errors?: string[];
}

export interface IStoreAdapter {
  readonly name: string;
  push(secrets: SecretEntry[], config: any): Promise<PushResult>;
  pull(keys: string[], config: any): Promise<PullResult>;
  testConnection(config: any): Promise<boolean>;
}
