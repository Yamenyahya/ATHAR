/*
 * Measured response times under stated conditions (for the SDD "Validation" section).
 * Prerequisites: `npm run db:reset` and `npm start` (API on API_URL, default http://localhost:3001).
 * Usage: node scripts/measure-latency.js            (prints a Markdown table)
 * It only reads data, logs in with demo accounts and logs out again; it does not change activities.
 */
const API = process.env.API_URL || 'http://localhost:3001';
const N = Number(process.env.N || 200);          // sequential requests per endpoint
const BURST = Number(process.env.BURST || 50);   // simultaneous requests in the burst test
const PASSWORD = 'Demo-Pass-123';

async function login(email) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
  return /athar_token=([^;]+)/.exec(res.headers.get('set-cookie'))[1];
}

async function timed(path, token) {
  const t0 = performance.now();
  const res = await fetch(`${API}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  await res.arrayBuffer();
  const ms = performance.now() - t0;
  if (res.status !== 200) throw new Error(`${path} returned ${res.status}`);
  return ms;
}

const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const row = (name, ms) => `| ${name} | ${ms.length} | ${pct(ms, 50).toFixed(1)} | ${pct(ms, 95).toFixed(1)} | ${Math.max(...ms).toFixed(1)} |`;

const vol = await login('vol01@athar.test');
const ngo = await login('ngo1@athar.test');
const list = await (await fetch(`${API}/api/opportunities?limit=5`)).json();
const oneId = list.data[0].id;
const mine = await (await fetch(`${API}/api/opportunities/mine`, { headers: { Authorization: `Bearer ${ngo}` } })).json();
const ownedId = mine.data[0].id;

const cases = [
  ['GET /api/opportunities (list, public)', '/api/opportunities', null],
  ['GET /api/opportunities/:id (one, public)', `/api/opportunities/${oneId}`, null],
  ['GET /api/recommendations (volunteer)', '/api/recommendations', vol],
  ['GET /api/opportunities/:id/fill-plan (NGO)', `/api/opportunities/${ownedId}/fill-plan`, ngo],
];

const lines = ['| Request | Requests | p50 (ms) | p95 (ms) | max (ms) |', '| --- | ---: | ---: | ---: | ---: |'];
for (const [name, path, token] of cases) {
  for (let i = 0; i < 10; i += 1) await timed(path, token); // warm-up, not counted
  const ms = [];
  for (let i = 0; i < N; i += 1) ms.push(await timed(path, token));
  lines.push(row(name, ms));
}
const t0 = performance.now();
const burst = await Promise.all(Array.from({ length: BURST }, () => timed('/api/opportunities', null)));
const wall = performance.now() - t0;
lines.push(row(`Burst: ${BURST} simultaneous GET /api/opportunities`, burst));

for (const token of [vol, ngo]) await fetch(`${API}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });

console.log(`Measured ${new Date().toISOString()} against ${API}, Node ${process.version}, ${N} sequential requests per row after 10 warm-up requests.`);
console.log(lines.join('\n'));
console.log(`\nBurst wall-clock time: ${wall.toFixed(0)} ms for ${BURST} requests.`);
