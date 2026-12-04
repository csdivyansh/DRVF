import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { corsOrigins, env } from './config/env.js';
import { errorHandler, HttpError, mockLatency, requireAuth, requireWrite } from './middleware/http.js';
import authRoutes from './routes/auth.js';
import dataSourceRoutes from './routes/dataSources.js';
import exceptionRoutes from './routes/exceptions.js';
import platformRoutes from './routes/platform.js';
import reconciliationRoutes from './routes/reconciliation.js';
import ruleRoutes from './routes/rules.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: corsOrigins, credentials: true }));
  app.use(express.json({ limit: '25mb' }));
  if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() }));

  app.use('/api', mockLatency);
  app.use('/api/auth', authRoutes);

  const secured = express.Router();
  secured.use(requireAuth, requireWrite);
  secured.use('/data-sources', dataSourceRoutes);
  secured.use('/rules', ruleRoutes);
  secured.use('/reconciliation', reconciliationRoutes);
  secured.use('/exceptions', exceptionRoutes);
  secured.use('/', platformRoutes);
  app.use('/api', secured);

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Route not found')));
  app.use(errorHandler);
  return app;
}
