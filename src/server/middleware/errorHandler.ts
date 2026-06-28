import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction): void {
  console.error('Error:', err);
  const status = err.status || 500;
  res.status(status).json({
    error: {
      code: err.code || 'internal-error',
      message: err.message || 'An internal error occurred',
      details: err.details || null,
    },
  });
}

export function requireAuth(req: any, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: { code: 'unauthorized', message: 'Authentication required' },
    });
    return;
  }
  const token = authHeader.substring(7);
  try {
    const jwt = require('jsonwebtoken');
    const secret = process.env.JWT_SECRET || 'envmesh-dev-secret';
    const decoded = jwt.verify(token, secret);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({
      error: { code: 'invalid-token', message: 'Invalid or expired token' },
    });
  }
}

export function requireRole(roles: string[]) {
  return (req: any, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({
        error: { code: 'unauthorized', message: 'Authentication required' },
      });
      return;
    }
    const { projectId } = req.params;
    if (projectId) {
      const db = req.db;
      const membership = db.getUserRole(projectId, req.user.id);
      if (!membership || !roles.includes(membership)) {
        res.status(403).json({
          error: { code: 'forbidden', message: `Requires one of roles: ${roles.join(', ')}` },
        });
        return;
      }
    }
    next();
  };
}
