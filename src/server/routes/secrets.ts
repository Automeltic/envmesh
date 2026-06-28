import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/errorHandler';
import { EncryptionEngine } from '../../core/encryption';
import { ConfigManager } from '../../core/config';
import { getAdapter } from '../../adapters';

export const secretsRouter = Router({ mergeParams: true });

secretsRouter.use(requireAuth);

secretsRouter.get('/', (req: Request, res: Response) => {
  const db = (req as any).db;
  const env = db.getEnvironment(req.params.envId);
  if (!env) {
    res.status(404).json({ error: { code: 'not-found', message: 'Environment not found' } });
    return;
  }
  const secrets: any[] = db.getSecrets(req.params.envId);
  const safeSecrets = secrets.map((s: any) => ({
    id: s.id,
    key: s.key,
    version: s.version,
    rotationPolicy: s.rotationPolicy,
    lastRotated: s.lastRotated,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  }));
  res.json({ secrets: safeSecrets });
});

secretsRouter.post('/', requireRole(['admin', 'editor']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const configMgr = (req as any).configMgr as ConfigManager;
  const { key, value, rotationPolicy } = req.body;

  if (!key || value === undefined) {
    res.status(400).json({ error: { code: 'validation-error', message: 'Key and value are required' } });
    return;
  }

  const env = db.getEnvironment(req.params.envId);
  if (!env) {
    res.status(404).json({ error: { code: 'not-found', message: 'Environment not found' } });
    return;
  }

  try {
    const masterKey = configMgr.loadMasterKey();
    const engine = new EncryptionEngine(masterKey);
    const encrypted = engine.encrypt(value);

    const secret = db.upsertSecret(
      req.params.envId,
      key,
      Buffer.from(encrypted.ciphertext, 'hex'),
      Buffer.from(encrypted.iv, 'hex'),
      Buffer.from(encrypted.authTag, 'hex'),
      rotationPolicy
    );

    db.addAuditLog(
      (req as any).user?.id || null,
      'create-secret',
      'secret',
      secret.id,
      JSON.stringify({ key, environment: env.name })
    );

    res.status(201).json({
      secret: {
        id: secret.id,
        key: secret.key,
        version: secret.version,
        rotationPolicy: secret.rotationPolicy,
        createdAt: secret.createdAt,
        updatedAt: secret.updatedAt,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: { code: 'encryption-error', message: err.message } });
  }
});

secretsRouter.get('/:key', requireRole(['admin', 'editor']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const configMgr = (req as any).configMgr as ConfigManager;

  const env = db.getEnvironment(req.params.envId);
  if (!env) {
    res.status(404).json({ error: { code: 'not-found', message: 'Environment not found' } });
    return;
  }

  const secret = db.getSecret(req.params.envId, req.params.key);
  if (!secret) {
    res.status(404).json({ error: { code: 'not-found', message: `Secret "${req.params.key}" not found` } });
    return;
  }

  try {
    const masterKey = configMgr.loadMasterKey();
    const engine = new EncryptionEngine(masterKey);
    const value = engine.decrypt({
      ciphertext: secret.encryptedValue.toString('hex'),
      iv: secret.iv.toString('hex'),
      authTag: secret.authTag.toString('hex'),
    });

    res.json({
      secret: {
        id: secret.id,
        key: secret.key,
        value,
        version: secret.version,
        rotationPolicy: secret.rotationPolicy,
        lastRotated: secret.lastRotated,
        createdAt: secret.createdAt,
        updatedAt: secret.updatedAt,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: { code: 'decryption-error', message: err.message } });
  }
});

secretsRouter.delete('/:key', requireRole(['admin']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const secret = db.getSecret(req.params.envId, req.params.key);
  if (!secret) {
    res.status(404).json({ error: { code: 'not-found', message: `Secret "${req.params.key}" not found` } });
    return;
  }
  db.deleteSecret(req.params.envId, req.params.key);
  db.addAuditLog(
    (req as any).user?.id || null,
    'delete-secret',
    'secret',
    secret.id,
    JSON.stringify({ key: req.params.key })
  );
  res.status(204).send();
});

secretsRouter.post('/push', requireRole(['admin', 'editor']), async (req: Request, res: Response) => {
  const db = (req as any).db;
  const configMgr = (req as any).configMgr as ConfigManager;
  const { storeConfigId } = req.body;

  const env = db.getEnvironment(req.params.envId);
  if (!env) {
    res.status(404).json({ error: { code: 'not-found', message: 'Environment not found' } });
    return;
  }

  let storeConfig;
  if (storeConfigId) {
    storeConfig = db.getStoreConfig(storeConfigId);
  } else {
    storeConfig = db.getDefaultStoreConfig(env.projectId);
  }

  if (!storeConfig) {
    res.status(404).json({ error: { code: 'not-found', message: 'No store configuration found' } });
    return;
  }

  try {
    const masterKey = configMgr.loadMasterKey();
    const engine = new EncryptionEngine(masterKey);
    const secrets: any[] = db.getSecrets(req.params.envId);

    const entries = secrets.map((s: any) => ({
      key: s.key,
      value: engine.decrypt({
        ciphertext: s.encryptedValue.toString('hex'),
        iv: s.iv.toString('hex'),
        authTag: s.authTag.toString('hex'),
      }),
    }));

    const adapter = getAdapter(storeConfig.storeType);
    const result = await adapter.push(entries, JSON.parse(storeConfig.config));

    db.addAuditLog(
      (req as any).user?.id || null,
      'push',
      'environment',
      req.params.envId,
      JSON.stringify({ store: storeConfig.storeType, count: result.pushedCount })
    );

    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: { code: 'push-error', message: err.message } });
  }
});

secretsRouter.post('/pull', requireRole(['admin', 'editor']), async (req: Request, res: Response) => {
  const db = (req as any).db;
  const configMgr = (req as any).configMgr as ConfigManager;
  const { storeConfigId } = req.body;

  const env = db.getEnvironment(req.params.envId);
  if (!env) {
    res.status(404).json({ error: { code: 'not-found', message: 'Environment not found' } });
    return;
  }

  let storeConfig;
  if (storeConfigId) {
    storeConfig = db.getStoreConfig(storeConfigId);
  } else {
    storeConfig = db.getDefaultStoreConfig(env.projectId);
  }

  if (!storeConfig) {
    res.status(404).json({ error: { code: 'not-found', message: 'No store configuration found' } });
    return;
  }

  try {
    const masterKey = configMgr.loadMasterKey();
    const engine = new EncryptionEngine(masterKey);
    const existingSecrets: any[] = db.getSecrets(req.params.envId);
    const keys = existingSecrets.map((s: any) => s.key);

    const adapter = getAdapter(storeConfig.storeType);
    const result = await adapter.pull(keys, JSON.parse(storeConfig.config));

    for (const secret of result.secrets) {
      const encrypted = engine.encrypt(secret.value);
      db.upsertSecret(
        req.params.envId,
        secret.key,
        Buffer.from(encrypted.ciphertext, 'hex'),
        Buffer.from(encrypted.iv, 'hex'),
        Buffer.from(encrypted.authTag, 'hex')
      );
    }

    db.addAuditLog(
      (req as any).user?.id || null,
      'pull',
      'environment',
      req.params.envId,
      JSON.stringify({ store: storeConfig.storeType, count: result.pulledCount })
    );

    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: { code: 'pull-error', message: err.message } });
  }
});
