import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { config } from './config.js';
import { originGuard } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import assistantRouter from './routes/assistant.js';
import authRouter from './routes/auth.js';
import opportunitiesRouter from './routes/opportunities.js';
import organizationsRouter from './routes/organizations.js';
import profileRouter from './routes/profile.js';
import recommendationsRouter from './routes/recommendations.js';
import registrationsRouter from './routes/registrations.js';

export function createApp(pool) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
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
  app.use('/api/assistant', assistantRouter(pool));

  /* Deployment: serve the built React app from the same origin, so cookies stay first-party and CORS is not needed.
   * Unknown /api routes still get the JSON 404 below; any other GET returns index.html for client-side routing. */
  if (config.clientDist) {
    const dist = path.resolve(config.clientDist);
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api(\/|$)).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
