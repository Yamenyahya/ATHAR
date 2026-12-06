import pg from 'pg';
import { config } from '../config.js';

export function createPool() {
  return new pg.Pool({ connectionString: config.databaseUrl, max: 20, idleTimeoutMillis: 10_000 });
}

/* Runs fn(client) inside one transaction. Rolls back on any error. */
export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
