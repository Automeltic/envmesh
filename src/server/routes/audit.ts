import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/errorHandler';

export const auditRouter = Router({ mergeParams: true });

auditRouter.use(requireAuth);

auditRouter.get('/', requireRole(['admin', 'editor', 'viewer']), (req: Request, res: Response) => {
  const db = (req as any).db;
  const limit = parseInt(req.query.limit as string) || 100;
  const offset = parseInt(req.query.offset as string) || 0;

  const logs = db.listAuditLogs(req.params.projectId, limit, offset);
  res.json({ auditLogs: logs });
});
