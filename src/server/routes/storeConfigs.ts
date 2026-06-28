import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/errorHandler';

export const storeConfigsRouter = Router({ mergeParams: true });

storeConfigsRouter.use(requireAuth);

storeConfigsRouter.get('/', requireRole(['admin', 'editor', 'viewer']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const configs = db.listStoreConfigs(req.params.projectId);
  res.json({ storeConfigs: configs });
});

storeConfigsRouter.post('/', requireRole(['admin']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const { storeType, config, isDefault } = req.body;
  if (!storeType || !config) {
    res.status(400).json({ error: { code: 'validation-error', message: 'storeType and config are required' } });
    return;
  }
  const storeConfig = db.createStoreConfig(req.params.projectId, storeType, config, isDefault || false);
  res.status(201).json({ storeConfig });
});

storeConfigsRouter.delete('/:id', requireRole(['admin']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const config = db.getStoreConfig(req.params.id);
  if (!config) {
    res.status(404).json({ error: { code: 'not-found', message: 'Store config not found' } });
    return;
  }
  db.deleteStoreConfig(req.params.id);
  res.status(204).send();
});
