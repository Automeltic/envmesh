import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/errorHandler';

export const projectsRouter = Router();

projectsRouter.use(requireAuth);

projectsRouter.get('/', (req: Request, res: Response) => {
  const db = (req as any).db;
  const projects = db.listProjects();
  res.json({ projects });
});

projectsRouter.post('/', (req: Request, res: Response) => {
  const db = (req as any).db;
  const { name, description } = req.body;
  if (!name) {
    res.status(400).json({
      error: { code: 'validation-error', message: 'Project name is required' },
    });
    return;
  }
  const existing = db.getProjectByName(name);
  if (existing) {
    res.status(409).json({
      error: { code: 'conflict', message: `Project "${name}" already exists` },
    });
    return;
  }
  const project = db.createProject(name, description || '');
  db.addAuditLog((req as any).user?.id || null, 'create-project', 'project', project.id, JSON.stringify({ name }));
  res.status(201).json({ project });
});

projectsRouter.get('/:id', (req: Request, res: Response) => {
  const db = (req as any).db;
  const project = db.getProject(req.params.id);
  if (!project) {
    res.status(404).json({
      error: { code: 'not-found', message: 'Project not found' },
    });
    return;
  }
  res.json({ project });
});

projectsRouter.put('/:id', requireRole(['admin']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const { name, description } = req.body;
  const project = db.updateProject(req.params.id, { name, description } as any);
  if (!project) {
    res.status(404).json({
      error: { code: 'not-found', message: 'Project not found' },
    });
    return;
  }
  db.addAuditLog((req as any).user?.id || null, 'update-project', 'project', project.id, JSON.stringify({ name, description }));
  res.json({ project });
});

projectsRouter.delete('/:id', requireRole(['admin']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const project = db.getProject(req.params.id);
  if (!project) {
    res.status(404).json({
      error: { code: 'not-found', message: 'Project not found' },
    });
    return;
  }
  db.deleteProject(req.params.id);
  db.addAuditLog((req as any).user?.id || null, 'delete-project', 'project', req.params.id, null);
  res.status(204).send();
});
