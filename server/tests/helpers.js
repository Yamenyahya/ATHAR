/* Shared test setup. Tests ALWAYS use a separate database and refuse to run against anything else. */
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://athar:athar_dev_pw@127.0.0.1:5432/athar_test';
process.env.JWT_SECRET = 'test-only-secret-0123456789abcdef0123456789abcdef';
process.env.FRONTEND_ORIGIN = 'http://localhost:5173';
process.env.BCRYPT_COST = '4';

if (!/test/i.test(new URL(process.env.DATABASE_URL).pathname)) {
  throw new Error('Refusing to run tests: the database name must contain "test" because tests reset the schema.');
}

const { createPool } = await import('../src/db/pool.js');
const { migrate } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');

export async function startServer({ reset = true } = {}) {
  const pool = createPool();
  await migrate({ reset, pool });
  const server = createApp(pool).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { pool, server, base, close: async () => { await new Promise((r) => server.close(r)); await pool.end(); } };
}

export function client(base) {
  return async function call(method, path, { body, token, headers = {} } = {}) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
    return { status: res.status, body: json, headers: res.headers };
  };
}

export const tokenFrom = (res) => /athar_token=([^;]+)/.exec(res.headers.get('set-cookie') || '')?.[1];

let counter = 0;
export async function signup(call, role = 'volunteer', extra = {}) {
  counter += 1;
  const res = await call('POST', '/api/auth/register', {
    body: { email: `user${counter}-${Date.now()}@test.example`, password: 'Passw0rd-test', fullName: `Test User ${counter}`, role, ...(role === 'ngo' ? { organizationName: `Test Org ${counter} ${Date.now()}` } : {}), ...extra },
  });
  if (res.status !== 201) throw new Error(`signup failed: ${JSON.stringify(res.body)}`);
  return { token: tokenFrom(res), user: res.body.user };
}

export const inDays = (d, hour = 10) => {
  const t = new Date();
  t.setUTCDate(t.getUTCDate() + d);
  t.setUTCHours(hour, 0, 0, 0);
  return t.toISOString();
};

export const activityBody = (overrides = {}) => ({
  title: 'Pack meal boxes for weekend distribution',
  description: 'Sort, pack and label meal boxes with a team lead. No experience needed at all.',
  cause: 'Food', city: 'Cairo', venue: 'Community hall, Nasr City',
  startsAt: inDays(5), durationHours: 3, capacity: 3,
  ...overrides,
});
