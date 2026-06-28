import { ConfigManager } from '../../src/core/config';
import path from 'path';
import fs from 'fs';

describe('ConfigManager', () => {
  const testDir = path.join(__dirname, '..', 'tmp', 'config-test');
  let configManager: ConfigManager;

  beforeEach(() => {
    if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });
    configManager = new ConfigManager(testDir);
  });

  afterEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe('config file operations', () => {
    it('should not exist initially', () => {
      expect(configManager.configExists()).toBe(false);
    });

    it('should save and load config', () => {
      configManager.saveConfig({
        version: '1.0',
        projectName: 'test-project',
        masterKeySource: 'file',
        environments: ['dev', 'prod'],
        autoCommit: true,
      });
      expect(configManager.configExists()).toBe(true);
      const loaded = configManager.loadConfig();
      expect(loaded.projectName).toBe('test-project');
      expect(loaded.environments).toEqual(['dev', 'prod']);
    });

    it('should return defaults when no config exists', () => {
      const config = configManager.loadConfig();
      expect(config.version).toBe('1.0');
      expect(config.environments).toEqual(['development', 'staging', 'production']);
    });
  });

  describe('master key operations', () => {
    it('should save and load master key', () => {
      const key = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
      configManager.saveMasterKey(key);
      expect(configManager.masterKeyExists()).toBe(true);
      const loaded = configManager.loadMasterKey();
      expect(loaded.toString('hex')).toBe(key.toString('hex'));
    });

    it('should throw when master key not found', () => {
      expect(() => configManager.loadMasterKey()).toThrow('Master key not found');
    });
  });

  describe('directory operations', () => {
    it('should return envmesh dir', () => {
      const dir = configManager.getEnvmeshDir();
      expect(dir).toBe(path.join(testDir, '.envmesh'));
    });

    it('should ensure directory exists', () => {
      configManager.ensureDir();
      expect(fs.existsSync(configManager.getEnvmeshDir())).toBe(true);
    });

    it('should return encrypted dir', () => {
      const dir = configManager.getEncryptedDir();
      expect(fs.existsSync(dir)).toBe(true);
    });
  });
});
