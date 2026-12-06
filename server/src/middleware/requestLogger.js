import { randomUUID } from 'node:crypto';
import { logger } from '../utils/logger.js';

/*
 * Centralised request logging. Logs method, route path (no query string), status, duration and user id.
 * It deliberately never reads the body, headers or cookies, so passwords and tokens cannot be logged.
 */
export function requestLogger(req, res, next) {
  const started = process.hrtime.bigint();
  req.id = randomUUID();
  res.setHeader('X-Request-Id', req.id);
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    logger.info('request', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      durationMs: Math.round(ms * 10) / 10,
      userId: req.user?.id,
    });
  });
  next();
}
