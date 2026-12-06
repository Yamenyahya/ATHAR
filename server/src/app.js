import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { originGuard } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import authRouter from './routes/auth.js';
import opportunitiesRouter from './routes/opportunities.js';
import organizationsRouter from './routes/organizations.js';
import profileRouter from './routes/profile.js';
import recommendationsRouter from './routes/recommendations.js';
import registrationsRouter from './routes/registrations.js';

export function createApp(pool) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(helmet());
  /* CORS: only the configured frontend origin may call the API from a browser, with cookies. */
  app.use(cors({ origin: config.frontendOrigin, credentials: true }));
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.use(originGuard);

  /* API responses are per-user and change often: never let a browser or proxy cache them. */
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', authRouter(pool));
  app.use('/api/profile', profileRouter(pool));
  app.use('/api/organizations', organizationsRouter(pool));
  app.use('/api/opportunities', opportunitiesRouter(pool));
  app.use('/api/registrations', registrationsRouter(pool));
  app.use('/api/recommendations', recommendationsRouter(pool));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
