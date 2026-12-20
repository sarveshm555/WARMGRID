import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config/env.js';
import type { IRepository } from './db/repository.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAiRouter } from './routes/ai.js';
import { createAllocationsRouter } from './routes/allocations.js';
import { createAuditRouter } from './routes/audit.js';
import { createAuthRouter } from './routes/auth.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createDeliveriesRouter } from './routes/deliveries.js';
import { healthRouter } from './routes/health.js';
import { createInventoryRouter } from './routes/inventory.js';
import { createReportsRouter } from './routes/reports.js';
import { createSheltersRouter } from './routes/shelters.js';
import { createVolunteersRouter } from './routes/volunteers.js';

export function createApp(repo: IRepository) {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = config.corsOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes('*') ||
          allowedOrigins.includes(origin)
        ) {
          callback(null, true);
        } else if (
          config.mode === 'local' &&
          config.nodeEnv !== 'production' &&
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        ) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );

  // Parse JSON for standard routes (raw binary upload route handles its own parser)
  app.use(express.json({ limit: '2mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', createAuthRouter(repo));
  app.use('/api/dashboard', createDashboardRouter(repo));
  app.use('/api/shelters', createSheltersRouter(repo));
  app.use('/api/inventory', createInventoryRouter(repo));
  app.use('/api/volunteers', createVolunteersRouter(repo));
  app.use('/api/allocations', createAllocationsRouter(repo));
  app.use('/api/deliveries', createDeliveriesRouter(repo));
  app.use('/api/ai', createAiRouter(repo));
  app.use('/api/reports', createReportsRouter(repo));
  app.use('/api/audit', createAuditRouter(repo));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
