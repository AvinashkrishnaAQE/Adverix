import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { errorHandler, notFoundHandler } from './api/middleware/error-handler.js';
import { apiLimiter } from './api/middleware/rate-limiter.js';
import authRoutes from './api/routes/auth.routes.js';
import usersRoutes from './api/routes/users.routes.js';
import workspaceRoutes from './api/routes/workspace.routes.js';
import campaignsRoutes from './api/routes/campaigns.routes.js';
import judgeRoutes from './api/routes/judge.routes.js';
import findingsRoutes from './api/routes/findings.routes.js';
import healthRoutes from './api/routes/health.routes.js';
import metaRoutes from './api/routes/meta.routes.js';
import projectsRoutes from './api/routes/projects.routes.js';
import { env } from './shared/config/env.js';
import { logger } from './shared/utils/logger.js';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(cors({ origin: env().FRONTEND_URL, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      // Headers are left out: they are long and bury the line that matters.
      serializers: {
        req: (req) => ({ ...req, headers: undefined }),
        res: (res) => ({ ...res, headers: undefined }),
      },
      // Health checks would drown the log.
      autoLogging: { ignore: (req) => req.url === '/api/health' },
    }),
  );

  app.use('/api', healthRoutes);
  app.use('/api/v1', apiLimiter);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', usersRoutes);
  app.use('/api/v1', workspaceRoutes);
  app.use('/api/v1', metaRoutes);
  app.use('/api/v1/projects/:projectId/campaigns', campaignsRoutes);
  app.use('/api/v1/projects/:projectId/judge', judgeRoutes);
  app.use('/api/v1/projects/:projectId', findingsRoutes);
  app.use('/api/v1/projects', projectsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
