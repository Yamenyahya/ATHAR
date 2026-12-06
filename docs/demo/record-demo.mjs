/*
 * Records the ATHAR live demo (docs/DEMO.md) against the real app: PostgreSQL + Express API + React (Vite).
 * Usage: node record.mjs <repoDir> <outDir>   (SPEED=0.2 for a quick preview run; PREVIEW=1 to save stills)
 */
import { createRequire } from 'module';
import { spawn, execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
const require = createRequire(process.env.PLAYWRIGHT_NODE_PATH || '/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const [REPO, OUT] = process.argv.slice(2);
const SPEED = Number(process.env.SPEED || 1);
const PREVIEW = process.env.PREVIEW === '1';
const BASE = 'http://localhost:5173';
const API = 'http://localhost:3001';
const PW = 'Demo-Pass-123';
fs.mkdirSync(OUT, { recursive: true });
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000 * SPEED));
const sh = (cmd, opts = {}) => execSync(cmd, { encoding: 'utf8', shell: '/bin/bash', ...opts });

/* ---------- start the stack ---------- */
sh(`cd ${REPO}/server && npm run db:reset >/dev/null 2>&1`);
let api; let apiLog = '';
const startApi = async () => {
  apiLog = '';
  api = spawn('node', ['src/server.js'], { cwd: `${REPO}/server`, stdio: ['ignore', 'pipe', 'pipe'] });
  api.stdout.on('data', (b) => { apiLog += b; }); api.stderr.on('data', (b) => { apiLog += b; });
  for (let i = 0; i < 50; i += 1) { try { if ((await fetch(`${API}/api/health`)).ok) return; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('API did not start');
};
const stopApi = async () => { api.kill('SIGINT'); await new Promise((r) => api.once('exit', r)); };
await startApi();
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { cwd: `${REPO}/client`, stdio: 'ignore' });
for (let i = 0; i < 60; i += 1) { try { if ((await fetch(BASE)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 250)); }

/* Real test run, captured before recording (uses the separate athar_test database). */
const testOut = sh(`cd ${REPO}/server && npm test 2>&1 || true`);

/* ---------- browser ---------- */
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  ...(PREVIEW ? {} : { recordVideo: { dir: OUT, size: { width: 1280, height: 800 } } }),
});
await ctx.addInitScript(() => {
  const draw = () => {
    if (!document.body || document.getElementById('demo-cap')) return;
    const st = document.createElement('style');
    st.textContent = `#demo-cap{position:fixed;left:0;right:0;bottom:0;z-index:99999;background:rgba(20,33,61,.94);color:#F6F4EE;font:500 19px/1.35 Inter,Arial,sans-serif;padding:14px 28px 16px;display:flex;gap:16px;align-items:center;min-height:64px}
      #demo-cap b{font:700 14px/1 Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;background:#F2A65A;color:#14213D;padding:7px 10px;border-radius:6px;white-space:nowrap}
      body{padding-bottom:90px!important} .demo-hl{outline:4px solid #F2A65A!important;outline-offset:3px!important;box-shadow:0 0 0 8px rgba(242,166,90,.35)!important;border-radius:6px}`;
    document.head.appendChild(st);
    const d = document.createElement('div'); d.id = 'demo-cap';
    let saved = {}; try { saved = JSON.parse(sessionStorage.getItem('demo-cap') || '{}'); } catch {}
    d.innerHTML = `<b>${saved.tag || ''}</b><span>${saved.text || ''}</span>`;
    if (!saved.text) d.style.display = 'none';
    document.body.appendChild(d);
  };
  document.addEventListener('DOMContentLoaded', draw);
  new MutationObserver(draw).observe(document.documentElement, { childList: true, subtree: true });
});
const page = await ctx.newPage();
let shot = 0;
const still = async (name) => { if (PREVIEW) await page.screenshot({ path: path.join(OUT, `${String(++shot).padStart(2, '0')}-${name}.jpg`), quality: 92, type: 'jpeg' }); };

async function cap(tag, text, secs = 3.5) {
  await page.evaluate(([t, x]) => {
    try { sessionStorage.setItem('demo-cap', JSON.stringify({ tag: t, text: x })); } catch {}
    const d = document.getElementById('demo-cap');
    if (d) { d.style.display = 'flex'; d.innerHTML = `<b>${t}</b><span>${x}</span>`; }
  }, [tag, text]);
  await wait(secs);
}
async function click(sel, secs = 0.9) {
  const loc = typeof sel === 'string' ? page.locator(sel).first() : sel;
  await loc.scrollIntoViewIfNeeded();
  await loc.evaluate((el) => el.classList.add('demo-hl'));
  await wait(secs);
  await loc.evaluate((el) => el.classList.remove('demo-hl')).catch(() => {});
  await loc.click();
}
async function type(sel, text) {
  const loc = page.locator(sel);
  await loc.scrollIntoViewIfNeeded();
  await loc.click(); await loc.fill('');
  await loc.pressSequentially(text, { delay: 45 * SPEED });
}
const scrollTo = async (sel) => { await page.locator(sel).first().evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'start' })); await wait(1.2); };
const top = async () => { await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' })); await wait(0.8); };

/* Full-screen card: a title card, or a terminal with real commands and outputs. */
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function card({ eyebrow, title, body = '', term = null, secs = 6 }) {
  const termHtml = term ? `<pre>${term.map((b, i) => `<div class="blk" style="animation-delay:${(0.5 + i * 1.6) * SPEED}s"><span class="cmd">$ ${esc(b.cmd)}</span>\n${esc(b.out)}</div>`).join('\n')}</pre>` : '';
  await page.setContent(`<!doctype html><html><head><style>
    body{margin:0;height:100vh;background:#14213D;color:#F6F4EE;font-family:Inter,Arial,sans-serif;display:flex;flex-direction:column;justify-content:${term ? 'flex-start' : 'center'};padding:${term ? '40px 56px' : '0 96px'};box-sizing:border-box}
    .eb{color:#F2A65A;font:700 15px Arial,sans-serif;letter-spacing:3px;text-transform:uppercase;margin-bottom:14px}
    h1{font:700 ${term ? 34 : 54}px/1.1 Arial,sans-serif;margin:0 0 16px} p{font-size:21px;line-height:1.45;color:#C9D3E3;margin:0 0 10px;max-width:1050px}
    pre{background:#0B1326;border:1px solid #33456E;border-radius:12px;padding:20px 24px;font:14.5px/1.45 'DejaVu Sans Mono',monospace;color:#DCE3EE;white-space:pre-wrap;margin:8px 0 0;overflow:hidden}
    .cmd{color:#F2A65A;font-weight:700} .blk{opacity:0;animation:in .4s ease-out forwards;margin-bottom:12px} @keyframes in{to{opacity:1}}
  </style></head><body><div class="eb">${eyebrow}</div><h1>${title}</h1>${body}${termHtml}</body></html>`);
  if (term && PREVIEW) console.log(term.map((b) => '$ ' + b.cmd + '\n' + b.out).join('\n'));
  await wait(0.6); await still(title.replace(/\W+/g, '-').slice(0, 30));
  await wait(secs);
}

/* Real curl runs (their exact command and output are shown on screen). */
const run = (cmd) => sh(`${cmd} 2>&1 || true`).trimEnd();
const pretty = (s) => { const i = s.indexOf('{'); if (i < 0) return s; try { return s.slice(0, i) + JSON.stringify(JSON.parse(s.slice(i)), null, 1).replace(/\n\s*/g, ' ').slice(0, 330); } catch { return s; } };

try {
  /* ---------- 0. Title ---------- */
  await card({ eyebrow: 'CSCE450201 · Milestone 2 · recorded live demo', title: 'ATHAR (أثر): volunteering made easy',
    body: `<p>A real run of the application: React frontend, Express API and PostgreSQL, with seeded demo accounts (invented data, password ${PW}).</p>
           <p>1 · Successful workflow &nbsp; 2 · Rejected invalid requests &nbsp; 3 · Unauthorized access attempts &nbsp; 4 · Smart Fill and its edge cases &nbsp; 5 · Persistence and tests</p>
           <p style="font-size:17px;margin-top:18px">Recorded ${new Date().toISOString().slice(0, 10)} · Node ${process.version} · PostgreSQL 16</p>`, secs: 7 });

  /* ---------- 1. Successful workflow (volunteer) ---------- */
  await page.goto(BASE); await page.waitForSelector('article.activity-card');
  await cap('1 · Workflow', 'A visitor sees open activities loaded from the API (GET /api/opportunities). Now a volunteer logs in.', 4);
  await still('discover-anon');
  await click('a[href="/login"]');
  await page.waitForSelector('#l-email');
  await cap('1 · Workflow', 'Log in as the demo volunteer vol13@athar.test. The API sets an httpOnly JWT cookie.', 1.5);
  await type('#l-email', 'vol13@athar.test'); await type('#l-password', PW);
  await click('button[type=submit]');
  await page.waitForSelector('#rec-heading');
  await cap('1 · Workflow', 'Smart Fill recommendations: each activity has a match score and plain reasons (GET /api/recommendations).', 4.5);
  await still('recommendations');
  await scrollTo('#rec-heading'); await wait(2.5); await top();

  await page.goto(`${BASE}/profile`); await page.waitForSelector('#slot-day');
  await cap('1 · Workflow', 'The volunteer adds a free slot (Friday) to the profile and saves it: PATCH /api/profile writes to PostgreSQL.', 2.5);
  await page.selectOption('#slot-day', '5'); await wait(0.8);
  await click('button:has-text("Add")');
  await click('button:has-text("Save profile")');
  await page.waitForSelector('.alert-success'); await wait(2.5);
  await still('profile-saved');

  await page.goto(BASE); await page.waitForSelector('article.activity-card');
  await cap('1 · Workflow', 'Open “Pack 3,000 meal boxes”: all 10 places are taken, and the NGO has Smart Fill switched on.', 2.5);
  await click(page.locator('a[href^="/opportunities/"]', { hasText: 'Pack 3,000 meal boxes' }).first());
  await page.waitForSelector('text=How sign-ups work here'); await wait(1.5);
  await scrollTo('text=How sign-ups work here'); await wait(3); await still('detail');
  await click('text=Join the waitlist');
  await page.waitForSelector('#j-transport');
  await cap('2 · Invalid request', 'Submitting the form empty is rejected: the error summary lists what is missing and nothing is saved.', 1.5);
  await click('button[type=submit]');
  await page.waitForSelector('.alert-danger'); await wait(3.5); await still('join-invalid');
  await cap('1 · Workflow', 'Now fill it in correctly and confirm. One database transaction decides: confirmed or waitlisted.', 1.5);
  await page.selectOption('#j-transport', 'public'); await wait(0.6);
  await click('#j-commit'); await click('button[type=submit]');
  await page.waitForSelector('.confirm-code');
  await cap('4 · Smart Fill', 'Signed up although the activity was “full”: the confirmed volunteers are unlikely to all turn up, so Smart Fill accepted one extra.', 6);
  await still('join-smartfill');
  await click('text=View my activities');
  await page.waitForSelector('article.activity-card');
  await click('text=Why this status?');
  await page.waitForSelector('.history-list');
  await cap('4 · Smart Fill', 'Every automatic decision is stored with its reason (registration_events audit trail).', 4.5);
  await still('audit');
  await cap('1 · Workflow', 'Cancel the place. The change is saved in the database; the page is reloaded to prove it.', 1.5);
  await click('button:has-text("Cancel my place")');
  await click('button:has-text("Yes, cancel")'); await wait(2);
  await page.reload(); await page.waitForSelector('text=You have not signed up for anything yet');
  await cap('1 · Workflow', 'After a full reload the place is gone: the cancellation was saved in PostgreSQL (the next waitlisted volunteer is promoted automatically).', 4.5);
  await still('cancelled-after-reload');

  /* ---------- 3. Unauthorized access (UI) ---------- */
  await page.goto(`${BASE}/ngo`); await page.waitForSelector('.status-error');
  await cap('3 · Unauthorized', 'A volunteer opens the NGO area: the role guard blocks it (the API would answer 403).', 4.5);
  await still('role-guard');
  await click('button:has-text("Log out")'); await wait(1.2);
  await page.goto(`${BASE}/my-activities`); await page.waitForURL(/login/);
  await cap('3 · Unauthorized', 'Logged out, “My activities” redirects to the login page (the API answers 401).', 4.5);
  await still('redirect-login');

  /* ---------- 2 + 3. API checks with real curl ---------- */
  const jar = '/tmp/vol13.txt'; const jar2 = '/tmp/ngo2.txt';
  run(`curl -s -c ${jar} -H "Content-Type: application/json" -d '{"email":"vol13@athar.test","password":"${PW}"}' ${API}/api/auth/login -o /dev/null`);
  run(`curl -s -c ${jar2} -H "Content-Type: application/json" -d '{"email":"ngo2@athar.test","password":"${PW}"}' ${API}/api/auth/login -o /dev/null`);
  const ngo1Act = (await (await fetch(`${API}/api/opportunities?q=meal`)).json()).data[0].id;
  const c1 = `curl -s -w ' → HTTP %{http_code}' -X POST ${API}/api/auth/register -H "Content-Type: application/json" -d '{"email":"nope","password":"x","fullName":"A","role":"volunteer"}'`;
  const c2 = `curl -s -w ' → HTTP %{http_code}' ${API}/api/registrations/me`;
  const c3 = `curl -s -w ' → HTTP %{http_code}' -b /tmp/vol13.txt -X POST ${API}/api/opportunities -H "Content-Type: application/json" -d '{"title":"Not allowed"}'`;
  const c4 = `curl -s -w ' → HTTP %{http_code}' -b /tmp/ngo2.txt -X PATCH ${API}/api/opportunities/${ngo1Act} -H "Content-Type: application/json" -d '{"capacity":99}'`;
  const r = (c) => pretty(run(c));
  await card({ eyebrow: '2 · Rejected invalid request · 3 · Unauthorized attempts (real API calls)', title: 'Every bad request gets a safe JSON error, no stack trace',
    term: [
      { cmd: c1, out: r(c1) },
      { cmd: c2 + '      # not logged in', out: r(c2) },
      { cmd: `curl -s -c /tmp/vol13.txt …/api/auth/login (vol13) and -c /tmp/ngo2.txt (ngo2)   # log in first`, out: '(cookies saved)' },
      { cmd: c3 + '      # volunteer tries to post', out: r(c3) },
      { cmd: c4 + '      # NGO 2 edits NGO 1’s activity', out: r(c4) },
    ], secs: 13 });

  /* ---------- 4. NGO side: forecast, edge case, CRUD ---------- */
  await page.goto(`${BASE}/login`); await page.waitForSelector('#l-email');
  await cap('4 · Smart Fill', 'Now the NGO side: log in as ngo1@athar.test, the verified NGO that owns the meal-box activity.', 1.5);
  await type('#l-email', 'ngo1@athar.test'); await type('#l-password', PW);
  await click('button[type=submit]');
  await page.waitForURL((u) => !u.pathname.includes('login'));
  await page.goto(`${BASE}/ngo`); await page.waitForSelector('.org-table');
  await cap('4 · Smart Fill', 'The dashboard lists only this NGO’s own activities (ownership is checked on the server).', 3.5);
  await click(page.locator('a:has-text("Manage"):near(:text("Pack 3,000 meal boxes"))').first());
  await page.waitForSelector('.chart-svg');
  await scrollTo('#plan-heading');
  await cap('4 · Smart Fill', 'The forecast: the chance of each possible turnout, the probability of having enough people, the expected shortfall and advice.', 6);
  await still('forecast');
  await top();
  await cap('4 · Edge case', 'Raise the capacity to 12. The forecast is recalculated; overbooking stays capped at 125% of capacity.', 1.5);
  await type('#cap', '12'); await click('button:has-text("Change")');
  await page.waitForSelector('.alert-success'); await wait(1); await scrollTo('#plan-heading'); await wait(4.5);
  await still('capacity-changed');

  await page.goto(`${BASE}/post`); await page.waitForSelector('#p-title');
  await cap('2 · Invalid request', 'Post an activity with an empty form: the server-side rules are shown as a list of problems.', 1.5);
  await click('button[type=submit]');
  await page.waitForSelector('.alert-danger'); await wait(3.5); await still('post-invalid');
  await cap('1 · Workflow', 'Now a valid activity: POST /api/opportunities creates it in PostgreSQL.', 1);
  const d = new Date(); d.setDate(d.getDate() + 9);
  await type('#p-title', 'Autumn school repainting day');
  await page.selectOption('#p-cause', 'Community'); await page.selectOption('#p-city', 'Cairo');
  await type('#p-venue', 'Public school, Heliopolis');
  await page.fill('#p-date', d.toISOString().slice(0, 10)); await page.fill('#p-time', '09:30');
  await type('#p-capacity', '15');
  await type('#p-desc', 'Paint classrooms and hallways with a team lead. Paint and brushes are provided.');
  await click('button[type=submit]');
  await page.waitForSelector('text=Your activity is posted'); await wait(3); await still('posted');
  await click('text=Manage this activity'); await page.waitForSelector('#smart-switch');
  await cap('1 · Workflow', 'Nobody has signed up yet, so the NGO can delete it (DELETE /api/opportunities/:id). With sign-ups the API refuses (409).', 2.5);
  await click('button:has-text("Delete")'); await page.waitForURL(/\/ngo$/); await wait(3);

  /* ---------- 5. Persistence across a restart ---------- */
  const before = apiLog.length;
  await stopApi();
  const stopLines = apiLog.slice(before).trim().split('\n').filter((l) => !/request/.test(l)).slice(-2).join('\n') || '(process exited)';
  const down = run(`curl -sS -m 2 ${API}/api/health`);
  const t1 = [{ cmd: 'Ctrl+C   # stop the Express API process', out: stopLines }, { cmd: `curl -sS ${API}/api/health`, out: down }];
  await card({ eyebrow: '5 · Persistence', title: 'Stop the API server, then start it again', term: t1, secs: 1.5 });
  await startApi();
  const startLine = apiLog.trim().split('\n').find((l) => /server_started/.test(l)) || '';
  await card({ eyebrow: '5 · Persistence', title: 'Stop the API server, then start it again',
    term: [...t1, { cmd: 'npm start      # runs node src/server.js', out: startLine }, { cmd: `curl -sS ${API}/api/health`, out: run(`curl -sS ${API}/api/health`) }], secs: 6 });
  await page.goto(`${BASE}/ngo`); await page.waitForSelector('.org-table');
  await cap('5 · Persistence', 'After the restart the NGO is still signed in and every activity, including the new capacity of 12, is still there.', 5.5);
  await still('after-restart');

  /* ---------- 5. Tests ---------- */
  const pick = (re) => (testOut.match(re) || [''])[0].trim();
  const lines = [
    pick(/ok \d+ - 40 volunteers racing for 10 spots[^\n]*/), pick(/ok \d+ - the same volunteer racing for two overlapping[^\n]*/),
    pick(/ok \d+ - Smart Fill never exceeds 125%[^\n]*/), pick(/ok \d+ - accepts extra sign-ups when confirmed volunteers[^\n]*/),
    pick(/ok \d+ - an NGO cannot edit or delete another NGO's activity[^\n]*/), pick(/ok \d+ - data persists across a server restart[^\n]*/),
    '…', pick(/# tests \d+/), pick(/# pass \d+/), pick(/# fail \d+/),
  ].filter(Boolean).join('\n');
  await card({ eyebrow: '4 · Smart Fill conflict case · automated evidence', title: '40 volunteers race for 10 places: exactly 10 confirmed',
    term: [{ cmd: 'cd server && npm test', out: lines }], secs: 10 });

  await card({ eyebrow: 'End of demo', title: 'Everything shown runs from the submitted ZIP',
    body: `<p>Setup: README.md · demo script: docs/DEMO.md · API: docs/API.md and the Postman collection · design: docs/ATHAR_SDD_v2.pdf</p><p>Demo accounts are invented; the password ${PW} is for local demos only.</p>`, secs: 5 });
} catch (e) {
  await page.screenshot({ path: path.join(OUT, 'fail.jpg'), type: 'jpeg' }).catch(() => {});
  console.log('FAILED at', page.url()); throw e;
} finally {
  const video = page.video();
  await ctx.close(); await browser.close();
  if (video) fs.renameSync(await video.path(), path.join(OUT, 'raw.webm'));
  try { api.kill(); } catch {} vite.kill();
  sh(`cd ${REPO}/server && npm run db:reset >/dev/null 2>&1`);
}
console.log('done');
