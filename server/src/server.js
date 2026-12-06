import { config } from './config.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { createApp } from './app.js';
import { logger } from './utils/logger.js';

const pool = createPool();
await migrate({ pool }); // creates tables on first run only
const app = createApp(pool);

const server = app.listen(config.port, () => logger.info('server_started', { port: config.port, env: config.env }));

const shutdown = (signal) => {
  logger.info('shutting_down', { signal });
  server.close(() => pool.end().then(() => process.exit(0)));
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
