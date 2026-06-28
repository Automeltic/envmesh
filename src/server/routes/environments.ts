import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/errorHandler';

export const environmentsRouter = Router({ mergeParams: true });

environmentsRouter.use(requireAuth);

environmentsRouter.get('/', (req: Request, res: Response) => {
  const db = (req as any).db;
  const project = db.getProject(req.params.projectId);
  if (!project) {
    res.status(404).json({ error: { code: 'not-found', message: 'Project not found' } });
    return;
  }
  const environments = db.getEnvironments(req.params.projectId);
  res.json({ environments });
});

environmentsRouter.post('/', requireRole(['admin', 'editor']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const { name } = req.body;
  if (!name) {
    res.status(400).json({ error: { code: 'validation-error', message: 'Environment name is required' } });
    return;
  }
  const project = db.getProject(req.params.projectId);
  if (!project) {
    res.status(404).json({ error: { code: 'not-found', message: 'Project not found' } });
    return;
  }
  const existing = db.getEnvironmentByName(req.params.projectId, name);
  if (existing) {
    res.status(409).json({ error: { code: 'conflict', message: `Environment "${name}" already exists` } });
    return;
  }
  const env = db.createEnvironment(req.params.projectId, name);
  db.addAuditLog((req as any).user?.id || null, 'create-environment', 'environment', env.id, JSON.stringify({ name, projectId: req.params.projectId }));
  res.status(201).json({ environment: env });
});
