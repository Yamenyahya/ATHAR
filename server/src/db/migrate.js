import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';
import { config } from '../config.js';

const schemaPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

export async function migrate({ reset = false, pool } = {}) {
  const own = !pool;
  const db = pool || new pg.Pool({ connectionString: config.databaseUrl });
  try {
    if (reset) {
      await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    }
    const { rows } = await db.query("SELECT to_regclass('public.users') AS t");
    if (rows[0].t) return false; // already migrated
    await db.query(readFileSync(schemaPath, 'utf8'));
    return true;
  } finally {
    if (own) await db.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const reset = process.argv.includes('--reset');
  migrate({ reset })
    .then((created) => console.log(created ? 'Database schema created.' : 'Database schema already up to date.'))
    .catch((err) => { console.error('Migration failed:', err.message); process.exit(1); });
}
