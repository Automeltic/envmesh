import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface Environment {
  id: string;
  projectId: string;
  name: string;
  isDefault: number;
  createdAt: string;
}

export interface Secret {
  id: string;
  environmentId: string;
  key: string;
  encryptedValue: Buffer;
  iv: Buffer;
  authTag: Buffer;
  version: number;
  rotationPolicy: string | null;
  lastRotated: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  authProvider: string;
  passwordHash?: string;
  createdAt: string;
}

export interface ProjectMembership {
  userId: string;
  projectId: string;
  role: 'admin' | 'editor' | 'viewer';
}

export interface StoreConfig {
  id: string;
  projectId: string;
  storeType: string;
  config: string;
  isDefault: number;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string | null;
  ipAddress: string | null;
  createdAt: string;
}

let sqlJsPromise: Promise<any> | null = null;

function getSqlJs(): Promise<any> {
  if (!sqlJsPromise) {
    const initSqlJs = require('sql.js');
    sqlJsPromise = initSqlJs();
  }
  return sqlJsPromise!;
}

export class DatabaseManager {
  private db: any;
  private dbPath: string;
  private ready: boolean = false;

  constructor(dbPath?: string) {
    this.dbPath = dbPath || path.join(process.cwd(), '.envmesh', 'envmesh.db');
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  async init(): Promise<void> {
    if (this.ready) return;
    const SQL = await getSqlJs();
    try {
      if (fs.existsSync(this.dbPath)) {
        const buffer = fs.readFileSync(this.dbPath);
        this.db = new SQL.Database(buffer);
      } else {
        this.db = new SQL.Database();
      }
    } catch {
      this.db = new SQL.Database();
    }
    this.initializeSchema();
    this.ready = true;
  }

  private save(): void {
    if (!this.db) return;
    const data = this.db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(this.dbPath, buffer);
  }

  private initializeSchema(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        description TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS environments (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        is_default INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        UNIQUE(project_id, name)
      );

      CREATE TABLE IF NOT EXISTS secrets (
        id TEXT PRIMARY KEY,
        environment_id TEXT NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        encrypted_value BLOB NOT NULL,
        iv BLOB NOT NULL,
        auth_tag BLOB NOT NULL,
        version INTEGER DEFAULT 1,
        rotation_policy TEXT,
        last_rotated TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        UNIQUE(environment_id, key)
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT,
        auth_provider TEXT DEFAULT 'local',
        password_hash TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS project_memberships (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('admin', 'editor', 'viewer')),
        PRIMARY KEY (user_id, project_id)
      );

      CREATE TABLE IF NOT EXISTS store_configs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        store_type TEXT NOT NULL,
        config_json TEXT NOT NULL,
        is_default INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id),
        action TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        details TEXT,
        ip_address TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);
    this.save();
  }

  private query(sql: string, params: any[] = []): any[] {
    const stmt = this.db.prepare(sql);
    if (params.length > 0) stmt.bind(params);
    const results: any[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      const mapped: any = {};
      for (const key of Object.keys(row)) {
        const val = row[key];
        const camelKey = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
        if (val instanceof Uint8Array) {
          mapped[camelKey] = Buffer.from(val);
        } else {
          mapped[camelKey] = val;
        }
      }
      results.push(mapped);
    }
    stmt.free();
    return results;
  }

  private run(sql: string, params: any[] = []): void {
    this.db.run(sql, params);
    this.save();
  }

  private get(sql: string, params: any[] = []): any | undefined {
    const results = this.query(sql, params);
    return results.length > 0 ? results[0] : undefined;
  }

  getDb(): any {
    return this.db;
  }

  close(): void {
    if (this.db) {
      this.save();
      this.db.close();
    }
  }

  // Project operations
  createProject(name: string, description: string = ''): Project {
    const id = uuidv4();
    this.run('INSERT INTO projects (id, name, description) VALUES (?, ?, ?)', [id, name, description]);

    const defaultEnvId = uuidv4();
    this.run('INSERT INTO environments (id, project_id, name, is_default) VALUES (?, ?, ?, 1)', [defaultEnvId, id, 'development']);
    this.run('INSERT INTO environments (id, project_id, name) VALUES (?, ?, ?)', [uuidv4(), id, 'staging']);
    this.run('INSERT INTO environments (id, project_id, name) VALUES (?, ?, ?)', [uuidv4(), id, 'production']);

    return this.getProject(id)!;
  }

  getProject(id: string): Project | undefined {
    return this.get('SELECT * FROM projects WHERE id = ?', [id]);
  }

  getProjectByName(name: string): Project | undefined {
    return this.get('SELECT * FROM projects WHERE name = ?', [name]);
  }

  listProjects(): Project[] {
    return this.query('SELECT * FROM projects ORDER BY name');
  }

  updateProject(id: string, updates: Partial<Project>): Project | undefined {
    const fields: string[] = [];
    const values: any[] = [];
    if (updates.name !== undefined) { fields.push('name = ?'); values.push(updates.name); }
    if (updates.description !== undefined) { fields.push('description = ?'); values.push(updates.description); }
    fields.push("updated_at = datetime('now')");
    values.push(id);
    this.run(`UPDATE projects SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.getProject(id);
  }

  deleteProject(id: string): void {
    this.run('DELETE FROM projects WHERE id = ?', [id]);
  }

  // Environment operations
  getEnvironments(projectId: string): Environment[] {
    return this.query('SELECT * FROM environments WHERE project_id = ? ORDER BY is_default DESC, name', [projectId]);
  }

  getEnvironment(id: string): Environment | undefined {
    return this.get('SELECT * FROM environments WHERE id = ?', [id]);
  }

  getEnvironmentByName(projectId: string, name: string): Environment | undefined {
    return this.get('SELECT * FROM environments WHERE project_id = ? AND name = ?', [projectId, name]);
  }

  createEnvironment(projectId: string, name: string): Environment {
    const id = uuidv4();
    this.run('INSERT INTO environments (id, project_id, name) VALUES (?, ?, ?)', [id, projectId, name]);
    return this.getEnvironment(id)!;
  }

  deleteEnvironment(id: string): void {
    this.run('DELETE FROM environments WHERE id = ?', [id]);
  }

  // Secret operations
  getSecrets(environmentId: string): Secret[] {
    return this.query('SELECT * FROM secrets WHERE environment_id = ? ORDER BY key', [environmentId]);
  }

  getSecret(environmentId: string, key: string): Secret | undefined {
    return this.get('SELECT * FROM secrets WHERE environment_id = ? AND key = ?', [environmentId, key]);
  }

  upsertSecret(
    environmentId: string,
    key: string,
    encryptedValue: Buffer,
    iv: Buffer,
    authTag: Buffer,
    rotationPolicy?: string
  ): Secret {
    const existing = this.getSecret(environmentId, key);
    if (existing) {
      const newVersion = existing.version + 1;
      this.run(
        `UPDATE secrets SET encrypted_value = ?, iv = ?, auth_tag = ?, version = ?,
        rotation_policy = COALESCE(?, rotation_policy), updated_at = datetime('now')
        WHERE environment_id = ? AND key = ?`,
        [encryptedValue, iv, authTag, newVersion, rotationPolicy || null, environmentId, key]
      );
      return this.getSecret(environmentId, key)!;
    } else {
      const id = uuidv4();
      this.run(
        `INSERT INTO secrets (id, environment_id, key, encrypted_value, iv, auth_tag, rotation_policy)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, environmentId, key, encryptedValue, iv, authTag, rotationPolicy || null]
      );
      return this.getSecret(environmentId, key)!;
    }
  }

  deleteSecret(environmentId: string, key: string): void {
    this.run('DELETE FROM secrets WHERE environment_id = ? AND key = ?', [environmentId, key]);
  }

  // User operations
  createUser(email: string, displayName: string, passwordHash?: string, authProvider: string = 'local'): User {
    const id = uuidv4();
    this.run(
      'INSERT INTO users (id, email, display_name, auth_provider, password_hash) VALUES (?, ?, ?, ?, ?)',
      [id, email, displayName, authProvider, passwordHash || null]
    );
    return this.getUser(id)!;
  }

  getUser(id: string): User | undefined {
    return this.get('SELECT * FROM users WHERE id = ?', [id]);
  }

  getUserByEmail(email: string): User | undefined {
    return this.get('SELECT * FROM users WHERE email = ?', [email]);
  }

  listUsers(): User[] {
    return this.query('SELECT * FROM users ORDER BY email');
  }

  // Membership operations
  addMember(projectId: string, userId: string, role: 'admin' | 'editor' | 'viewer'): void {
    this.run(
      'INSERT OR REPLACE INTO project_memberships (user_id, project_id, role) VALUES (?, ?, ?)',
      [userId, projectId, role]
    );
  }

  getMembers(projectId: string): (ProjectMembership & { email: string; displayName: string })[] {
    return this.query(
      `SELECT pm.*, u.email, u.display_name as displayName
      FROM project_memberships pm
      JOIN users u ON u.id = pm.user_id
      WHERE pm.project_id = ?`,
      [projectId]
    );
  }

  getUserRole(projectId: string, userId: string): string | undefined {
    const row = this.get(
      'SELECT role FROM project_memberships WHERE project_id = ? AND user_id = ?',
      [projectId, userId]
    );
    return row?.role;
  }

  removeMember(projectId: string, userId: string): void {
    this.run('DELETE FROM project_memberships WHERE project_id = ? AND user_id = ?', [projectId, userId]);
  }

  // Store config operations
  createStoreConfig(projectId: string, storeType: string, config: object, isDefault: boolean = false): StoreConfig {
    const id = uuidv4();
    if (isDefault) {
      this.run('UPDATE store_configs SET is_default = 0 WHERE project_id = ?', [projectId]);
    }
    this.run(
      'INSERT INTO store_configs (id, project_id, store_type, config_json, is_default) VALUES (?, ?, ?, ?, ?)',
      [id, projectId, storeType, JSON.stringify(config), isDefault ? 1 : 0]
    );
    return this.getStoreConfig(id)!;
  }

  getStoreConfig(id: string): StoreConfig | undefined {
    return this.get('SELECT * FROM store_configs WHERE id = ?', [id]);
  }

  listStoreConfigs(projectId: string): StoreConfig[] {
    return this.query('SELECT * FROM store_configs WHERE project_id = ? ORDER BY is_default DESC', [projectId]);
  }

  getDefaultStoreConfig(projectId: string): StoreConfig | undefined {
    return this.get('SELECT * FROM store_configs WHERE project_id = ? AND is_default = 1', [projectId]);
  }

  deleteStoreConfig(id: string): void {
    this.run('DELETE FROM store_configs WHERE id = ?', [id]);
  }

  // Audit log operations
  addAuditLog(
    userId: string | null,
    action: string,
    targetType: string,
    targetId: string | null,
    details: string | null,
    ipAddress: string | null = null
  ): AuditLog {
    const id = uuidv4();
    this.run(
      'INSERT INTO audit_logs (id, user_id, action, target_type, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, userId, action, targetType, targetId, details, ipAddress]
    );
    return this.getAuditLog(id)!;
  }

  getAuditLog(id: string): AuditLog | undefined {
    return this.get('SELECT * FROM audit_logs WHERE id = ?', [id]);
  }

  listAuditLogs(projectId?: string, limit: number = 100, offset: number = 0): AuditLog[] {
    if (projectId) {
      return this.query(
        `SELECT al.* FROM audit_logs al
        WHERE al.target_id IN (SELECT id FROM environments WHERE project_id = ?)
        OR al.target_id = ?
        ORDER BY al.created_at DESC LIMIT ? OFFSET ?`,
        [projectId, projectId, limit, offset]
      );
    }
    return this.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ? OFFSET ?', [limit, offset]);
  }
}
