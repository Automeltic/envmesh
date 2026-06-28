import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { json } from 'express';
import { authRouter } from './routes/auth';
import { projectsRouter } from './routes/projects';
import { environmentsRouter } from './routes/environments';
import { secretsRouter } from './routes/secrets';
import { auditRouter } from './routes/audit';
import { storeConfigsRouter } from './routes/storeConfigs';
import { errorHandler } from './middleware/errorHandler';
import { DatabaseManager } from '../core/database';
import { ConfigManager } from '../core/config';
import path from 'path';

export async function createServer(db?: DatabaseManager, configMgr?: ConfigManager) {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(morgan('dev'));
  app.use(json());

  const database = db || new DatabaseManager();
  if (!db) await database.init();
  const config = configMgr || new ConfigManager();

  app.use((req: any, _res, next) => {
    req.db = database;
    req.configMgr = config;
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
    });
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/projects', projectsRouter);
  app.use('/api/v1/projects/:projectId/environments', environmentsRouter);
  app.use('/api/v1/projects/:projectId/environments/:envId/secrets', secretsRouter);
  app.use('/api/v1/projects/:projectId/audit-logs', auditRouter);
  app.use('/api/v1/projects/:projectId/store-configs', storeConfigsRouter);

  app.use(errorHandler);

  return app;
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  (async () => {
    const app = await createServer();
    app.listen(port, () => {
      console.log(`EnvMesh Server running on port ${port}`);
    });
  })();
}
