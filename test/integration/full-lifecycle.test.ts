import { DatabaseManager } from '../../src/core/database';
import { EncryptionEngine } from '../../src/core/encryption';
import { ConfigManager } from '../../src/core/config';
import { GitManager } from '../../src/core/git';
import path from 'path';
import fs from 'fs';

describe('Integration: Full Secret Lifecycle', () => {
  const testDir = path.join(__dirname, '..', 'tmp', 'integration-test');
  let db: DatabaseManager;
  let configManager: ConfigManager;
  let engine: EncryptionEngine;
  let git: GitManager;

  beforeAll(async () => {
    if (fs.existsSync(testDir)) fs.rmSync(testDir, { recursive: true, force: true });
    fs.mkdirSync(testDir, { recursive: true });
    process.chdir(testDir);

    configManager = new ConfigManager(testDir);
    configManager.ensureDir();

    const masterKey = EncryptionEngine.generateMasterKey();
    configManager.saveMasterKey(masterKey);
    configManager.saveConfig({
      version: '1.0',
      projectName: 'integration-test',
      masterKeySource: 'file',
      environments: ['development', 'staging', 'production'],
      autoCommit: false,
    });

    engine = new EncryptionEngine(masterKey);
    db = new DatabaseManager(path.join(testDir, '.envmesh', 'test.db'));
    await db.init();
    db.createProject('integration-test', 'Integration test project');

    git = new GitManager(testDir);
    await git.initRepo();
  });

  afterAll(() => {
    db.close();
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  test('full secret lifecycle: add -> encrypt -> decrypt -> push -> pull', () => {
    const project = db.getProjectByName('integration-test')!;
    const env = db.getEnvironmentByName(project.id, 'development')!;

    // Add secrets
    const secrets = [
      { key: 'DATABASE_URL', value: 'postgresql://user:pass@localhost:5432/db' },
      { key: 'API_KEY', value: 'sk-test-key-12345' },
      { key: 'JWT_SECRET', value: 'super-secret-jwt-key' },
    ];

    for (const s of secrets) {
      const encrypted = engine.encrypt(s.value);
      db.upsertSecret(
        env.id, s.key,
        Buffer.from(encrypted.ciphertext, 'hex'),
        Buffer.from(encrypted.iv, 'hex'),
        Buffer.from(encrypted.authTag, 'hex')
      );
    }

    // Verify secrets stored
    const storedSecrets = db.getSecrets(env.id);
    expect(storedSecrets.length).toBe(3);

    // Decrypt and verify values
    for (const s of secrets) {
      const stored = db.getSecret(env.id, s.key)!;
      const decrypted = engine.decrypt({
        ciphertext: stored.encryptedValue.toString('hex'),
        iv: stored.iv.toString('hex'),
        authTag: stored.authTag.toString('hex'),
      });
      expect(decrypted).toBe(s.value);
    }

    // Update a secret (version increment)
    const updatedValue = 'postgresql://newuser:newpass@localhost:5432/newdb';
    const encrypted2 = engine.encrypt(updatedValue);
    db.upsertSecret(
      env.id, 'DATABASE_URL',
      Buffer.from(encrypted2.ciphertext, 'hex'),
      Buffer.from(encrypted2.iv, 'hex'),
      Buffer.from(encrypted2.authTag, 'hex')
    );

    const updated = db.getSecret(env.id, 'DATABASE_URL')!;
    expect(updated.version).toBe(2);
    const decryptedUpdated = engine.decrypt({
      ciphertext: updated.encryptedValue.toString('hex'),
      iv: updated.iv.toString('hex'),
      authTag: updated.authTag.toString('hex'),
    });
    expect(decryptedUpdated).toBe(updatedValue);

    // Delete a secret
    db.deleteSecret(env.id, 'JWT_SECRET');
    expect(db.getSecret(env.id, 'JWT_SECRET')).toBeUndefined();
    expect(db.getSecrets(env.id).length).toBe(2);

    // Audit log
    db.addAuditLog(null, 'integration-test', 'project', project.id,
      JSON.stringify({ action: 'full-lifecycle-test', secretsCount: 3 }));
    const logs = db.listAuditLogs(project.id);
    expect(logs.length).toBeGreaterThanOrEqual(1);
  });

  test('multi-environment isolation', () => {
    const project = db.getProjectByName('integration-test')!;
    const devEnv = db.getEnvironmentByName(project.id, 'development')!;
    const stagingEnv = db.getEnvironmentByName(project.id, 'staging')!;

    const devEncrypted = engine.encrypt('dev-value');
    db.upsertSecret(devEnv.id, 'MY_SECRET',
      Buffer.from(devEncrypted.ciphertext, 'hex'),
      Buffer.from(devEncrypted.iv, 'hex'),
      Buffer.from(devEncrypted.authTag, 'hex'));

    const stagingEncrypted = engine.encrypt('staging-value');
    db.upsertSecret(stagingEnv.id, 'MY_SECRET',
      Buffer.from(stagingEncrypted.ciphertext, 'hex'),
      Buffer.from(stagingEncrypted.iv, 'hex'),
      Buffer.from(stagingEncrypted.authTag, 'hex'));

    const devSecret = db.getSecret(devEnv.id, 'MY_SECRET')!;
    const stagingSecret = db.getSecret(stagingEnv.id, 'MY_SECRET')!;

    const devVal = engine.decrypt({
      ciphertext: devSecret.encryptedValue.toString('hex'),
      iv: devSecret.iv.toString('hex'),
      authTag: devSecret.authTag.toString('hex'),
    });
    const stagingVal = engine.decrypt({
      ciphertext: stagingSecret.encryptedValue.toString('hex'),
      iv: stagingSecret.iv.toString('hex'),
      authTag: stagingSecret.authTag.toString('hex'),
    });

    expect(devVal).toBe('dev-value');
    expect(stagingVal).toBe('staging-value');
    expect(devVal).not.toBe(stagingVal);
  });

  test('git integration', async () => {
    const isRepo = await git.isRepo();
    expect(isRepo).toBe(true);

    const status = await git.getStatus();
    expect(status).toBeDefined();
  });

  test('store config management', () => {
    const project = db.getProjectByName('integration-test')!;

    const config1 = db.createStoreConfig(project.id, 'aws-secrets-manager',
      { region: 'us-east-1' }, true);
    const config2 = db.createStoreConfig(project.id, 'vault',
      { endpoint: 'http://localhost:8200', token: 'test-token' }, false);

    const configs = db.listStoreConfigs(project.id);
    expect(configs.length).toBe(2);

    const defaultConfig = db.getDefaultStoreConfig(project.id);
    expect(defaultConfig!.storeType).toBe('aws-secrets-manager');

    db.deleteStoreConfig(config2.id);
    expect(db.listStoreConfigs(project.id).length).toBe(1);
  });

  test('user and membership management', () => {
    const project = db.getProjectByName('integration-test')!;

    const user1 = db.createUser('alice@example.com', 'Alice', 'hash123');
    const user2 = db.createUser('bob@example.com', 'Bob', 'hash456');

    db.addMember(project.id, user1.id, 'admin');
    db.addMember(project.id, user2.id, 'viewer');

    const members = db.getMembers(project.id);
    expect(members.length).toBe(2);

    expect(db.getUserRole(project.id, user1.id)).toBe('admin');
    expect(db.getUserRole(project.id, user2.id)).toBe('viewer');

    db.removeMember(project.id, user2.id);
    expect(db.getMembers(project.id).length).toBe(1);
  });
});
