/*
 * Used only by the public demo deployment (render.yaml): creates the tables, then loads the invented demo data
 * once, when SEED_DEMO_DATA=true and the database has no users yet. It deletes nothing unless RESET_DEMO_DATA=true.
 */
import pg from 'pg';
import { config } from '../config.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
try {
  /* RESET_DEMO_DATA=true wipes the database and loads fresh demo data on this start. Set it for one deploy only. */
  const reset = process.env.RESET_DEMO_DATA === 'true';
  if (reset) console.log('RESET_DEMO_DATA=true: dropping all data and reloading the demo data.');
  await migrate({ pool, reset });
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM users');
  if (process.env.SEED_DEMO_DATA === 'true' && rows[0].n === 0) {
    await seed(pool);
    console.log('Demo data loaded (database was empty).');
  } else {
    console.log(`Seed skipped (${rows[0].n} users already present or SEED_DEMO_DATA is not "true").`);
  }
} finally {
  await pool.end();
}
