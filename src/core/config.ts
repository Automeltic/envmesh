import path from 'path';
import fs from 'fs';
import os from 'os';
import { EncryptionEngine } from './encryption';

export interface EnvMeshConfig {
  version: string;
  projectName: string;
  masterKeySource: 'file' | 'env' | 'keychain' | 'passphrase';
  defaultStore?: string;
  environments: string[];
  autoCommit: boolean;
}

const DEFAULT_CONFIG: EnvMeshConfig = {
  version: '1.0',
  projectName: '',
  masterKeySource: 'file',
  environments: ['development', 'staging', 'production'],
  autoCommit: true,
};

export class ConfigManager {
  private configPath: string;
  private envmeshDir: string;

  constructor(basePath?: string) {
    const bp = basePath || process.cwd();
    this.envmeshDir = path.join(bp, '.envmesh');
    this.configPath = path.join(this.envmeshDir, 'config.json');
  }

  getEnvmeshDir(): string {
    return this.envmeshDir;
  }

  getConfigPath(): string {
    return this.configPath;
  }

  ensureDir(): void {
    if (!fs.existsSync(this.envmeshDir)) {
      fs.mkdirSync(this.envmeshDir, { recursive: true });
    }
  }

  configExists(): boolean {
    return fs.existsSync(this.configPath);
  }

  loadConfig(): EnvMeshConfig {
    if (!this.configExists()) {
      return { ...DEFAULT_CONFIG };
    }
    const raw = fs.readFileSync(this.configPath, 'utf8');
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  }

  saveConfig(config: EnvMeshConfig): void {
    this.ensureDir();
    fs.writeFileSync(this.configPath, JSON.stringify(config, null, 2));
  }

  getMasterKeyPath(): string {
    return path.join(this.envmeshDir, 'master.key');
  }

  masterKeyExists(): boolean {
    return fs.existsSync(this.getMasterKeyPath());
  }

  saveMasterKey(key: Buffer): void {
    this.ensureDir();
    fs.writeFileSync(this.getMasterKeyPath(), key.toString('hex'), { mode: 0o600 });
  }

  loadMasterKey(): Buffer {
    const config = this.loadConfig();
    if (config.masterKeySource === 'env') {
      const envKey = process.env.ENVMESH_MASTER_KEY;
      if (!envKey) throw new Error('ENVMESH_MASTER_KEY environment variable not set');
      return Buffer.from(envKey, 'hex');
    }
    if (config.masterKeySource === 'passphrase') {
      const passphrase = process.env.ENVMESH_PASSPHRASE;
      if (!passphrase) throw new Error('ENVMESH_PASSPHRASE environment variable not set');
      const { key } = EncryptionEngine.generateKeyFromPassphrase(passphrase);
      return key;
    }
    if (!this.masterKeyExists()) {
      throw new Error('Master key not found. Run "envmesh init" first.');
    }
    const hex = fs.readFileSync(this.getMasterKeyPath(), 'utf8').trim();
    return Buffer.from(hex, 'hex');
  }

  getEncryptedDir(): string {
    const dir = path.join(this.envmeshDir, 'encrypted');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }
}
