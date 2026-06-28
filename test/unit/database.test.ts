import { DatabaseManager } from '../../src/core/database';
import path from 'path';
import fs from 'fs';

describe('DatabaseManager', () => {
  const testDbPath = path.join(__dirname, '..', 'tmp', 'test.db');
  let db: DatabaseManager;

  beforeEach(async () => {
    const dir = path.dirname(testDbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    db = new DatabaseManager(testDbPath);
    await db.init();
  });

  afterEach(() => {
    db.close();
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  });

  describe('Project CRUD', () => {
    it('should create a project with default environments', () => {
      const project = db.createProject('test-project', 'A test project');
      expect(project.name).toBe('test-project');
      expect(project.description).toBe('A test project');
      expect(project.id).toBeDefined();

      const envs = db.getEnvironments(project.id);
      expect(envs.length).toBe(3);
      expect(envs.map(e => e.name)).toContain('development');
      expect(envs.map(e => e.name)).toContain('staging');
      expect(envs.map(e => e.name)).toContain('production');
    });

    it('should get project by id', () => {
      const created = db.createProject('get-by-id');
      const found = db.getProject(created.id);
      expect(found).toBeDefined();
      expect(found!.name).toBe('get-by-id');
    });

    it('should get project by name', () => {
      db.createProject('by-name');
      const found = db.getProjectByName('by-name');
      expect(found).toBeDefined();
      expect(found!.name).toBe('by-name');
    });

    it('should list all projects', () => {
      db.createProject('proj-a');
      db.createProject('proj-b');
      const projects = db.listProjects();
      expect(projects.length).toBe(2);
    });

    it('should update a project', () => {
      const project = db.createProject('update-me');
      db.updateProject(project.id, { name: 'updated-name', description: 'updated desc' });
      const updated = db.getProject(project.id);
      expect(updated!.name).toBe('updated-name');
      expect(updated!.description).toBe('updated desc');
    });

    it('should delete a project', () => {
      const project = db.createProject('delete-me');
      db.deleteProject(project.id);
      expect(db.getProject(project.id)).toBeUndefined();
    });
  });

  describe('Environment CRUD', () => {
    it('should create an environment', () => {
      const project = db.createProject('env-test');
      const env = db.createEnvironment(project.id, 'custom-env');
      expect(env.name).toBe('custom-env');
    });

    it('should get environment by name', () => {
      const project = db.createProject('env-by-name');
      const env = db.getEnvironmentByName(project.id, 'development');
      expect(env).toBeDefined();
      expect(env!.name).toBe('development');
    });

    it('should delete an environment', () => {
      const project = db.createProject('env-delete');
      const env = db.getEnvironmentByName(project.id, 'staging')!;
      db.deleteEnvironment(env.id);
      expect(db.getEnvironment(env.id)).toBeUndefined();
    });
  });

  describe('Secret CRUD', () => {
    it('should create and retrieve a secret', () => {
      const project = db.createProject('secret-test');
      const env = db.getEnvironmentByName(project.id, 'development')!;
      const secret = db.upsertSecret(
        env.id, 'DATABASE_URL',
        Buffer.from('encrypted-value'), Buffer.from('iv'), Buffer.from('auth-tag')
      );
      expect(secret.key).toBe('DATABASE_URL');
      expect(secret.version).toBe(1);

      const found = db.getSecret(env.id, 'DATABASE_URL');
      expect(found).toBeDefined();
      expect(found!.key).toBe('DATABASE_URL');
    });

    it('should increment version on update', () => {
      const project = db.createProject('version-test');
      const env = db.getEnvironmentByName(project.id, 'development')!;
      db.upsertSecret(env.id, 'KEY', Buffer.from('v1'), Buffer.from('iv'), Buffer.from('tag'));
      db.upsertSecret(env.id, 'KEY', Buffer.from('v2'), Buffer.from('iv2'), Buffer.from('tag2'));
      const secret = db.getSecret(env.id, 'KEY');
      expect(secret!.version).toBe(2);
    });

    it('should list secrets for an environment', () => {
      const project = db.createProject('list-test');
      const env = db.getEnvironmentByName(project.id, 'development')!;
      db.upsertSecret(env.id, 'KEY1', Buffer.from('v1'), Buffer.from('iv'), Buffer.from('tag'));
      db.upsertSecret(env.id, 'KEY2', Buffer.from('v2'), Buffer.from('iv'), Buffer.from('tag'));
      const secrets = db.getSecrets(env.id);
      expect(secrets.length).toBe(2);
    });

    it('should delete a secret', () => {
      const project = db.createProject('delete-secret');
      const env = db.getEnvironmentByName(project.id, 'development')!;
      db.upsertSecret(env.id, 'DELETE_ME', Buffer.from('v'), Buffer.from('iv'), Buffer.from('tag'));
      db.deleteSecret(env.id, 'DELETE_ME');
      expect(db.getSecret(env.id, 'DELETE_ME')).toBeUndefined();
    });
  });

  describe('User CRUD', () => {
    it('should create a user', () => {
      const user = db.createUser('test@example.com', 'Test User', 'hash123');
      expect(user.email).toBe('test@example.com');
      expect(user.displayName).toBe('Test User');
    });

    it('should get user by email', () => {
      db.createUser('find@example.com', 'Find Me', 'hash');
      const user = db.getUserByEmail('find@example.com');
      expect(user).toBeDefined();
      expect(user!.email).toBe('find@example.com');
    });

    it('should list all users', () => {
      db.createUser('a@example.com', 'A', 'hash');
      db.createUser('b@example.com', 'B', 'hash');
      expect(db.listUsers().length).toBe(2);
    });
  });

  describe('Membership operations', () => {
    it('should add and get members', () => {
      const project = db.createProject('membership-test');
      const user = db.createUser('member@example.com', 'Member', 'hash');
      db.addMember(project.id, user.id, 'editor');
      const members = db.getMembers(project.id);
      expect(members.length).toBe(1);
      expect(members[0].role).toBe('editor');
    });

    it('should get user role', () => {
      const project = db.createProject('role-test');
      const user = db.createUser('role@example.com', 'Role', 'hash');
      db.addMember(project.id, user.id, 'admin');
      expect(db.getUserRole(project.id, user.id)).toBe('admin');
    });

    it('should remove a member', () => {
      const project = db.createProject('remove-member');
      const user = db.createUser('remove@example.com', 'Remove', 'hash');
      db.addMember(project.id, user.id, 'viewer');
      db.removeMember(project.id, user.id);
      expect(db.getMembers(project.id).length).toBe(0);
    });
  });

  describe('Store config operations', () => {
    it('should create and list store configs', () => {
      const project = db.createProject('store-test');
      db.createStoreConfig(project.id, 'aws-secrets-manager', { region: 'us-east-1' }, true);
      const configs = db.listStoreConfigs(project.id);
      expect(configs.length).toBe(1);
      expect(configs[0].storeType).toBe('aws-secrets-manager');
    });

    it('should get default store config', () => {
      const project = db.createProject('default-store');
      db.createStoreConfig(project.id, 'vault', { endpoint: 'http://localhost:8200' }, true);
      db.createStoreConfig(project.id, 'aws-secrets-manager', { region: 'us-east-1' }, false);
      const defaultConfig = db.getDefaultStoreConfig(project.id);
      expect(defaultConfig!.storeType).toBe('vault');
    });
  });

  describe('Audit log operations', () => {
    it('should add and list audit logs', () => {
      const project = db.createProject('audit-test');
      db.addAuditLog(null, 'create-project', 'project', project.id, JSON.stringify({ name: 'audit-test' }));
      const logs = db.listAuditLogs(project.id);
      expect(logs.length).toBe(1);
      expect(logs[0].action).toBe('create-project');
    });
  });
});
