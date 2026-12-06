/*
 * End-to-end check in a real browser against the real API and database.
 * Prerequisites: PostgreSQL running, `npm run db:reset` in server/, API on :3001, client dev server on :5173.
 * Run from a folder where Playwright is installed:  node e2e/run.mjs
 */
import { createRequire } from 'module';
const require = createRequire(process.env.PLAYWRIGHT_NODE_PATH || '/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const BASE = process.env.CLIENT_URL || 'http://localhost:5173';
const OUT = process.env.SHOT_DIR || new URL('../docs/evidence/screens/', import.meta.url).pathname;
const PASSWORD = 'Demo-Pass-123';
const log = [];
const ok = (name, cond) => log.push(`${cond ? 'PASS' : 'FAIL'}  ${name}`);

const browser = await chromium.launch();
const errors = [];
const newPage = async (width = 1440, height = 900) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return { ctx, page };
};
const login = async (page, email) => {
  await page.goto(`${BASE}/login`);
  await page.fill('#l-email', email); await page.fill('#l-password', PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForURL((u) => !u.pathname.includes('login'));
};

/* ---------- anonymous visitor ---------- */
{
  const { ctx, page } = await newPage();
  await page.goto(BASE);
  await page.waitForSelector('article.activity-card');
  ok('anonymous: Discover lists activities from the API', (await page.locator('article.activity-card').count()) >= 8);
  ok('anonymous: no recommendations section', (await page.locator('#rec-heading').count()) === 0);
  await page.goto(`${BASE}/my-activities`);
  await page.waitForURL(/login/);
  ok('anonymous: protected page redirects to login', true);
  await page.fill('#l-email', 'vol13@athar.test'); await page.fill('#l-password', 'wrong-pass1');
  await page.click('button[type=submit]');
  await page.waitForSelector('.alert-danger');
  ok('wrong password shows a generic error', /Incorrect email or password/.test(await page.locator('.alert-danger').innerText()));
  await ctx.close();
}

/* ---------- brand-new account through the UI (registration, cold start) ---------- */
{
  const { ctx, page } = await newPage();
  await page.goto(`${BASE}/register`);
  await page.click('button[type=submit]');
  await page.waitForSelector('.field-error');
  ok('register: empty submit shows field errors', (await page.locator('.field-error').count()) >= 3);
  await page.fill('#r-name', 'Newcomer Volunteer'); await page.fill('#r-email', `newbie${Date.now()}@athar.test`); await page.fill('#r-password', 'onlyletters');
  await page.click('button[type=submit]');
  ok('register: weak password rejected', (await page.locator('#r-password-error').count()) === 1);
  await page.fill('#r-password', 'Newcomer-123');
  await page.click('button[type=submit]');
  await page.waitForURL(/profile/);
  ok('register: account created and signed in', true);
  await page.goto(BASE);
  await page.waitForSelector('#rec-heading');
  ok('cold start: new volunteer still gets recommendations and a profile prompt', (await page.locator('.why-match').count()) === 3 && (await page.locator('text=Complete your profile').count()) === 1);
  await ctx.close();
}

/* ---------- seeded volunteer: recommendations, profile, Smart Fill join ---------- */
{
  const { ctx, page } = await newPage();
  await login(page, 'vol13@athar.test');
  await page.waitForSelector('#rec-heading');
  ok('volunteer: recommendations with reasons are shown', (await page.locator('.why-match').count()) === 3);
  await page.screenshot({ path: `${OUT}/discover-volunteer-1440.png` });

  await page.goto(`${BASE}/profile`);
  await page.waitForSelector('#slot-day');
  await page.selectOption('#slot-day', '5');
  await page.click('button:has-text("Add")');
  await page.click('button:has-text("Save profile")');
  await page.waitForSelector('.alert-success');
  ok('profile saved (PATCH) and shows new availability', (await page.locator('.slot-list li').count()) >= 1);
  await page.screenshot({ path: `${OUT}/profile-1440.png` });

  await page.goto(BASE);
  await page.waitForSelector('article.activity-card');
  await page.click('a[href^="/opportunities/"] >> text=Pack 3,000 meal boxes');
  await page.waitForSelector('text=How sign-ups work here');
  ok('detail shows Smart Fill explanation', true);
  await page.click('text=Join the waitlist');
  await page.waitForSelector('#j-transport');
  await page.click('button[type=submit]');
  await page.waitForSelector('.alert-danger');
  ok('join form: invalid submit shows summary', (await page.locator('.alert-danger li').count()) === 2);
  await page.screenshot({ path: `${OUT}/join-invalid-1440.png` });
  await page.selectOption('#j-transport', 'public');
  await page.check('#j-commit');
  await page.click('button[type=submit]');
  await page.waitForSelector('.confirm-code');
  const text = await page.locator('main').innerText();
  ok('Smart Fill confirms a volunteer although the activity is "full"', /You are signed up/.test(text) && /Smart Fill/.test(text));
  await page.screenshot({ path: `${OUT}/join-smartfill-1440.png` });

  await page.click('text=View my activities');
  await page.waitForSelector('article.activity-card');
  await page.click('text=Why this status?');
  await page.waitForSelector('.history-list');
  ok('audit trail explains the decision', /overbooked to cover expected no shows/.test(await page.locator('.history-list').innerText()));
  await page.screenshot({ path: `${OUT}/my-activities-1440.png` });

  await page.goto(`${BASE}/ngo`);
  await page.waitForSelector('.status-error');
  ok('volunteer cannot open the NGO area (role guard)', /ngo accounts/.test(await page.locator('.status-error').innerText()));
  await ctx.close();
}

/* ---------- NGO: dashboard, forecast, attendance, CRUD ---------- */
{
  const { ctx, page } = await newPage();
  await login(page, 'ngo1@athar.test');
  await page.waitForSelector('.org-table');
  ok('NGO: dashboard lists own activities only', (await page.locator('.org-table tbody tr').count()) >= 4);
  await page.screenshot({ path: `${OUT}/ngo-dashboard-1440.png` });
  await page.click('a:has-text("Manage"):near(:text("Pack 3,000 meal boxes"))');
  await page.waitForSelector('.chart-svg');
  ok('NGO: forecast chart and advice visible', (await page.locator('.plan-advice').innerText()).length > 20);
  await page.screenshot({ path: `${OUT}/ngo-fill-plan-1440.png` });
  const before = await page.locator('.plan-stats').innerText();
  await page.fill('#cap', '12');
  await page.click('button:has-text("Change")');
  await page.waitForSelector('.alert-success');
  ok('NGO: changing capacity updates the forecast', before !== (await page.locator('.plan-stats').innerText()));

  await page.goto(`${BASE}/post`);
  await page.click('button[type=submit]');
  await page.waitForSelector('.alert-danger');
  ok('post form: invalid submit lists problems', (await page.locator('.alert-danger li').count()) >= 6);
  const d = new Date(); d.setDate(d.getDate() + 9);
  await page.fill('#p-title', 'Autumn school repainting day');
  await page.selectOption('#p-cause', 'Community'); await page.selectOption('#p-city', 'Cairo');
  await page.fill('#p-venue', 'Public school, Heliopolis');
  await page.fill('#p-date', d.toISOString().slice(0, 10)); await page.fill('#p-time', '09:30');
  await page.fill('#p-capacity', '15');
  await page.fill('#p-desc', 'Paint classrooms and hallways with a team lead. Paint and brushes are provided.');
  await page.click('button[type=submit]');
  await page.waitForSelector('text=Your activity is posted');
  ok('post form: valid submit saves to the database', true);
  await page.click('text=Manage this activity');
  await page.waitForSelector('#smart-switch');
  await page.click('button:has-text("Delete")');
  await page.waitForURL(/\/ngo$/);
  ok('NGO: empty activity can be deleted', true);
  await ctx.close();
}

/* ---------- responsive checks of the new screens ---------- */
for (const [w, h] of [[375, 812], [768, 1024]]) {
  const { ctx, page } = await newPage(w, h);
  await login(page, 'ngo1@athar.test');
  await page.waitForSelector('.org-table');
  await page.click('a:has-text("Manage"):near(:text("Pack 3,000 meal boxes"))');
  await page.waitForSelector('.chart-svg');
  await page.screenshot({ path: `${OUT}/ngo-fill-plan-${w}.png` });
  ok(`NGO forecast has no horizontal scroll @${w}`, !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
  await ctx.close();
}
{
  const { ctx, page } = await newPage(375, 812);
  await login(page, 'vol14@athar.test');
  await page.waitForSelector('#rec-heading');
  await page.screenshot({ path: `${OUT}/discover-volunteer-375.png` });
  ok('volunteer Discover has no horizontal scroll @375', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
  await ctx.close();
}

ok('no unexpected console or page errors', errors.length === 0);
if (errors.length) log.push('   errors: ' + errors.join(' | '));
await browser.close();
console.log(log.join('\n'));
