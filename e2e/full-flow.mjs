/*
 * Full click-through of every feature, as a real user would do it, in a real browser.
 * It creates its own new volunteer and NGO accounts (unique emails) and also uses the seeded demo accounts.
 * Run against a freshly seeded database: CLIENT_URL=http://localhost:4000 node e2e/full-flow.mjs
 * It changes data, so on a shared site reset the demo data afterwards.
 */
import { createRequire } from 'module';
const require = createRequire(process.env.PLAYWRIGHT_NODE_PATH || '/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const BASE = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
const PW = 'Demo-Pass-123';
const stamp = Date.now().toString(36);
const results = [];
const errors = [];
let current = '';

async function check(name, fn) {
  current = name;
  try { await fn(); results.push(['PASS', name]); console.log(`PASS  ${name}`); }
  catch (e) { results.push(['FAIL', name]); console.log(`FAIL  ${name}\n      ${String(e.message || e).split('\n')[0]}`); }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

const browser = await chromium.launch();
async function newPage(width = 1280, height = 860) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${current}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) errors.push(`${current}: ${m.text()}`); });
  page.on('response', (r) => { if (r.url().startsWith(BASE) && r.status() >= 500) errors.push(`${current}: HTTP ${r.status()} ${r.url()}`); });
  page.setDefaultTimeout(15000);
  return { ctx, page };
}
async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.fill('#l-email', email); await page.fill('#l-password', PW);
  await page.click('form button[type=submit]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
const h1 = (page) => page.locator('h1').first().innerText();
const futureDate = (days) => { const d = new Date(Date.now() + days * 864e5); return d.toISOString().slice(0, 10); };

/* ---------------- Visitor ---------------- */
{
  const { ctx, page } = await newPage();
  await check('visitor: Discover lists activities from the database', async () => {
    await page.goto(BASE);
    await page.waitForSelector('article.activity-card');
    must(await page.locator('article.activity-card').count() >= 5, 'fewer than 5 activities');
  });
  await check('visitor: search, city, cause, urgent, skill-based filters and sorting all change the list', async () => {
    const count = () => page.locator('article.activity-card').count();
    const all = await count();
    await page.fill('#f-search', 'meal'); await page.waitForTimeout(700);
    const meal = await count(); must(meal >= 1 && meal < all, `search did not narrow (${meal} of ${all})`);
    await page.fill('#f-search', ''); await page.waitForTimeout(700);
    await page.selectOption('#f-city', 'Alexandria'); await page.waitForTimeout(700);
    const alex = await count(); must(alex >= 1 && alex < all, 'city filter did not narrow');
    for (const t of await page.locator('article.activity-card').allInnerTexts()) must(t.includes('Alexandria'), 'non-Alexandria activity shown');
    await page.click('text=Clear all filters'); await page.waitForTimeout(700);
    must(await count() === all, 'clear filters did not restore the list');
    const causes = await page.locator('#f-cause option').allInnerTexts();
    await page.selectOption('#f-cause', { label: causes[1] }); await page.waitForTimeout(700);
    must(await count() < all, 'cause filter did not narrow');
    await page.click('text=Clear all filters'); await page.waitForTimeout(500);
    await page.check('#f-urgent'); await page.waitForTimeout(700);
    must(await count() < all, 'urgent filter did not narrow');
    await page.uncheck('#f-urgent'); await page.check('#f-skill'); await page.waitForTimeout(700);
    must(await count() < all, 'skill-based filter did not narrow');
    await page.uncheck('#f-skill');
    const sorts = await page.locator('#f-sort option').evaluateAll((os) => os.map((o) => o.value));
    for (const v of sorts) { await page.selectOption('#f-sort', v); await page.waitForTimeout(400); must(await count() === all, `sort ${v} changed the number of results`); }
  });
  await check('visitor: activity page opens, "Log in to join" goes to login and back to the join form', async () => {
    await page.goto(BASE); await page.waitForSelector('article.activity-card');
    await page.locator('article.activity-card a[href^="/opportunities/"]').first().click();
    await page.waitForSelector('text=Log in to join');
    await page.click('text=Log in to join');
    await page.waitForURL(/\/login/);
    await page.fill('#l-email', 'vol05@athar.test'); await page.fill('#l-password', PW);
    await page.click('form button[type=submit]');
    await page.waitForURL(/\/join$/);
    must(/Join/.test(await h1(page)), 'did not return to the join form');
  });
  await check('visitor: login with a wrong password shows an error and stays on login', async () => {
    const { ctx: c2, page: p2 } = await newPage();
    await p2.goto(`${BASE}/login`); await p2.fill('#l-email', 'vol13@athar.test'); await p2.fill('#l-password', 'wrong-password-1');
    await p2.click('form button[type=submit]');
    await p2.waitForSelector('.alert-danger');
    must(p2.url().includes('/login'), 'left the login page');
    await c2.close();
  });
  await check('visitor: About and not-found pages render', async () => {
    await page.goto(`${BASE}/about`); must((await h1(page)).length > 3, 'about has no heading');
    await page.goto(`${BASE}/no-such-page`); must((await h1(page)).includes('could not find'), 'no not-found page');
  });
  await ctx.close();
}

/* ---------------- New volunteer ---------------- */
let joinedTitle = '';
{
  const { ctx, page } = await newPage();
  await check('volunteer: sign up as a new volunteer and land on the profile', async () => {
    await page.goto(`${BASE}/register`);
    await page.click('form button[type=submit]');
    await page.waitForSelector('.field-error');
    await page.fill('#r-name', 'Test Volunteer ' + stamp);
    await page.fill('#r-email', `vol-${stamp}@flow.example`);
    await page.fill('#r-password', 'Strong-pass-123');
    await page.selectOption('#r-city', 'Cairo');
    await page.click('form button[type=submit]');
    await page.waitForURL(/\/profile/);
  });
  await check('volunteer: edit profile (phone, skills, causes, add and remove free hours) and it is saved', async () => {
    await page.fill('#p-phone', '01012345678');
    await page.check('#sk-teaching'); await page.check('#sk-graphic-design');
    await page.locator('input[id^="in-"]').first().check();
    await page.selectOption('#slot-day', '5'); await page.click('button:has-text("Add")');
    await page.selectOption('#slot-day', '6'); await page.click('button:has-text("Add")');
    must(await page.locator('.slot-list li').count() === 2, 'slots not added');
    await page.locator('.slot-list li button').last().click();
    must(await page.locator('.slot-list li').count() === 1, 'slot not removed');
    await page.click('button:has-text("Save profile")');
    await page.waitForSelector('.alert-success');
    await page.reload(); await page.waitForSelector('#p-phone');
    must((await page.inputValue('#p-phone')).replace(/\D/g, '').endsWith('1012345678'), 'phone not saved');
    must(await page.isChecked('#sk-graphic-design'), 'skill not saved');
    must(await page.locator('.slot-list li').count() === 1, 'free hours not saved');
  });
  await check('volunteer: recommendations with reasons appear on Discover', async () => {
    await page.goto(BASE);
    await page.waitForSelector('#rec-heading');
    must(await page.locator('.why-match, [class*="why"]').count() >= 1 || (await page.content()).includes('match'), 'no recommendation reasons');
  });
  await check('volunteer: join an activity with free places and get confirmed', async () => {
    await page.goto(BASE); await page.waitForSelector('article.activity-card');
    const cards = page.locator('article.activity-card');
    let opened = false;
    for (let i = 0; i < await cards.count(); i += 1) {
      const t = await cards.nth(i).innerText();
      if (/spots? left/i.test(t) && !/0 of/.test(t) && !/full/i.test(t)) { await cards.nth(i).locator('a[href^="/opportunities/"]').first().click(); opened = true; break; }
    }
    must(opened, 'no activity with free places');
    joinedTitle = await h1(page);
    await page.click('a:has-text("Join this activity")');
    await page.click('form button[type=submit]');
    await page.waitForSelector('.alert-danger, .error-summary, [role=alert]');
    await page.selectOption('#j-transport', 'own'); await page.fill('#j-notes', 'Happy to help'); await page.check('#j-commit');
    await page.click('form button[type=submit]');
    await page.waitForSelector('text=You are signed up');
  });
  await check('volunteer: edit transport and note of the sign-up', async () => {
    await page.goto(`${BASE}/my-activities`); await page.waitForSelector('article.activity-card');
    await page.locator('button:has-text("Edit my details")').first().click();
    await page.locator('select[id^="t-"]').first().selectOption('public');
    await page.locator('textarea[id^="n-"]').first().fill('Arriving by metro');
    await page.locator('form.edit-reg button[type=submit]').click();
    await page.waitForSelector('text=were saved');
    await page.reload(); await page.waitForSelector('article.activity-card');
    const text = await page.locator('main').innerText();
    must(text.includes('Public transport') && text.includes('Arriving by metro'), 'edited details not shown after reload');
  });
  await check('volunteer: "Why this status?" shows the stored decision', async () => {
    await page.locator('button:has-text("Why this status?")').first().click();
    await page.waitForSelector('.history-list li');
  });
  await check('volunteer: cancel the place; it disappears after reload', async () => {
    const before = await page.locator('article.activity-card').count();
    await page.locator('button:has-text("Cancel my place")').first().click();
    await page.click('button:has-text("Yes, cancel")');
    await page.waitForSelector('text=was cancelled');
    await page.reload(); await page.waitForTimeout(800);
    must(await page.locator('article.activity-card').count() === before - 1, 'cancelled sign-up still listed');
  });
  await check('volunteer: NGO and admin pages are blocked', async () => {
    for (const p of ['/ngo', '/post', '/admin']) { await page.goto(BASE + p); await page.waitForSelector('.status-error'); }
  });
  await check('volunteer: log out', async () => {
    await page.goto(BASE); await page.click('button:has-text("Log out")');
    await page.waitForSelector('a:has-text("Log in")');
    await page.goto(`${BASE}/my-activities`); await page.waitForURL(/\/login/);
  });
  await ctx.close();
}

/* ---------------- New NGO ---------------- */
const orgName = `Flow Test Org ${stamp}`;
{
  const { ctx, page } = await newPage();
  await check('NGO: sign up as a new organisation and land on the dashboard', async () => {
    await page.goto(`${BASE}/register`);
    await page.check('#role-ngo');
    await page.fill('#r-name', 'Test Coordinator ' + stamp);
    await page.fill('#r-org', orgName);
    await page.fill('#r-email', `ngo-${stamp}@flow.example`);
    await page.fill('#r-password', 'Strong-pass-123');
    await page.click('form button[type=submit]');
    await page.waitForURL(/\/ngo$/);
    must((await h1(page)).includes(orgName), 'dashboard title is not the organisation name');
    await page.waitForSelector('text=Verification pending');
  });
  await check('NGO: edit organisation details (validation, then save) and the header updates', async () => {
    await page.click('#org-heading ~ button, section[aria-labelledby="org-heading"] button:has-text("Edit details")');
    await page.fill('#org-email', 'not-an-email'); await page.click('button:has-text("Save details")');
    await page.waitForSelector('#org-email-error');
    await page.fill('#org-email', `contact-${stamp}@flow.example`);
    await page.fill('#org-name', orgName + ' Renamed');
    await page.selectOption('#org-city', 'Giza');
    await page.click('button:has-text("Save details")');
    await page.waitForSelector('text=Organisation details saved');
    must((await h1(page)).includes('Renamed'), 'header did not update');
    await page.reload(); await page.waitForSelector('section[aria-labelledby="org-heading"] dd');
    must((await page.locator('section[aria-labelledby="org-heading"]').innerText()).includes('Giza'), 'city not saved');
  });
  let manageUrl = '';
  await check('NGO: post an activity (empty form rejected, valid form accepted)', async () => {
    await page.goto(`${BASE}/post`);
    await page.click('form button[type=submit]');
    await page.waitForSelector('.error-summary, [role=alert]');
    await page.fill('#p-title', `Flow test tree planting ${stamp}`);
    await page.selectOption('#p-cause', { index: 1 }); await page.selectOption('#p-city', 'Cairo');
    await page.fill('#p-venue', 'Al-Azhar Park, main gate');
    await page.fill('#p-date', futureDate(10)); await page.fill('#p-time', '09:00');
    await page.fill('#p-duration', '3'); await page.fill('#p-capacity', '6');
    await page.fill('#p-desc', 'Plant saplings and water them with a park ranger. Gloves are provided.');
    await page.check('#p-smart');
    await page.click('form button[type=submit]');
    await page.waitForSelector('text=Your activity is posted');
    await page.click('text=Manage this activity');
    await page.waitForSelector('#plan-heading');
    manageUrl = page.url();
  });
  await check('NGO: edit the activity details and see them on the public page', async () => {
    await page.click('section[aria-labelledby="details-heading"] button:has-text("Edit details")');
    await page.fill('#e-title', `Flow test tree planting day ${stamp}`);
    await page.fill('#e-venue', 'Al-Azhar Park, south gate');
    await page.selectOption('#e-skill', 'Photography');
    await page.check('#e-urgent');
    await page.click('button:has-text("Save changes")');
    await page.waitForSelector('text=Activity details saved');
    must((await h1(page)).includes('tree planting day'), 'title not updated on manage page');
    const id = manageUrl.split('/').pop();
    await page.goto(`${BASE}/opportunities/${id}`);
    await page.waitForSelector(`h1:has-text("tree planting day")`);
    const t = await page.locator('main').innerText();
    must(t.includes('south gate') && t.includes('tree planting day'), 'public page does not show the edits');
    await page.goto(manageUrl); await page.waitForSelector('#plan-heading');
  });
  await check('NGO: change capacity and toggle Smart Fill', async () => {
    await page.fill('#cap', '8'); await page.click('button:has-text("Change")');
    await page.waitForSelector('text=Capacity changed to 8');
    const wasOn = await page.isChecked('#smart-switch');
    must(wasOn, 'Smart Fill was ticked when posting but is not on');
    await page.click('#smart-switch'); await page.waitForSelector('.alert-success:has-text("Smart Fill is off")');
    must(!(await page.isChecked('#smart-switch')), 'switch did not turn off');
    await page.click('#smart-switch'); await page.waitForSelector('.alert-success:has-text("Smart Fill is on")');
    must(await page.isChecked('#smart-switch'), 'switch did not turn on');
  });
  await check('NGO: delete an activity nobody joined', async () => {
    await page.click('button:has-text("Delete (only if nobody signed up)")');
    await page.waitForURL(/\/ngo$/);
    /* wait until the manage page is gone and the dashboard list (or its empty state) has loaded */
    await page.waitForFunction(() => !document.querySelector('#plan-heading') && !document.querySelector('main [role="status"].loading-state, main .spinner-border') && /Your activities/.test(document.querySelector('main').innerText));
    must(!(await page.locator('main').innerText()).includes(`tree planting day ${stamp}`), 'deleted activity still listed');
  });
  await check('NGO: post a second activity and cancel it', async () => {
    await page.goto(`${BASE}/post`);
    await page.fill('#p-title', `Flow test book sorting ${stamp}`);
    await page.selectOption('#p-cause', { index: 2 }); await page.selectOption('#p-city', 'Giza');
    await page.fill('#p-venue', 'Public library, Dokki'); await page.fill('#p-date', futureDate(12)); await page.fill('#p-time', '11:00');
    await page.fill('#p-capacity', '4'); await page.fill('#p-desc', 'Sort donated books by age group and label the boxes for schools.');
    await page.click('form button[type=submit]'); await page.waitForSelector('text=Your activity is posted');
    await page.click('text=Manage this activity'); await page.waitForSelector('#plan-heading');
    await page.click('button:has-text("Cancel activity")'); await page.click('button:has-text("Yes, cancel it")');
    await page.waitForSelector('text=Activity cancelled');
    await page.goto(`${BASE}/ngo`); await page.waitForSelector('.org-table');
    must((await page.locator('.org-table').innerText()).includes('Cancelled'), 'cancelled status not shown');
  });
  await ctx.close();
}

/* ---------------- Seeded NGO: attendance and completion on a past activity ---------------- */
{
  const { ctx, page } = await newPage();
  await check('NGO (demo): record attendance on a past activity and mark it completed', async () => {
    await login(page, 'ngo1@athar.test');
    must(page.url().endsWith('/ngo'), 'NGO did not land on the dashboard');
    await page.waitForSelector('.org-table');
    await page.locator('.org-table tbody tr', { hasText: 'winter-clothes' }).locator('a:has-text("Manage")').click();
    await page.waitForSelector('#plan-heading');
    must(await page.locator('button:has-text("Attended")').count() === 3, 'yesterday\'s activity does not list 3 volunteers to mark');
    await page.locator('button:has-text("Attended"):not([disabled])').first().click();
    await page.waitForSelector('text=marked as attended');
    await page.locator('button:has-text("Absent"):not([disabled])').first().click();
    await page.waitForSelector('text=marked as absent');
    await page.click('button:has-text("Mark as completed")');
    await page.waitForSelector('text=Activity marked as completed');
    must(!(await page.locator('button:has-text("Edit details")').count()), 'completed activity is still editable');
  });
  await ctx.close();
}

/* ---------------- Admin ---------------- */
{
  const { ctx, page } = await newPage();
  await check('admin: lands on the admin page and sees all organisations', async () => {
    await login(page, 'admin@athar.test');
    await page.waitForURL(/\/admin$/);
    await page.waitForSelector('.org-table');
    must((await page.locator('.org-table').innerText()).includes(orgName), 'new NGO not listed');
  });
  await check('admin: verify the new organisation, then remove verification', async () => {
    const row = page.locator('.org-table tbody tr', { hasText: orgName });
    await row.locator('button:has-text("Verify")').click();
    await page.waitForSelector('text=is now verified');
    must((await page.locator('.org-table tbody tr', { hasText: orgName }).innerText()).includes('Verified NGO'), 'badge not shown');
    await page.locator('.org-table tbody tr', { hasText: orgName }).locator('button:has-text("Remove verification")').click();
    await page.waitForSelector('text=is no longer verified');
  });
  await check('admin: volunteer and NGO pages are blocked', async () => {
    for (const p of ['/my-activities', '/ngo']) { await page.goto(BASE + p); await page.waitForSelector('.status-error'); }
  });
  await ctx.close();
}

/* ---------------- Phones ---------------- */
{
  const { ctx, page } = await newPage(375, 812);
  const noSideScroll = async (label) => must(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), `${label} scrolls sideways on a phone`);
  await check('phone: menu opens, NGO dashboard and manage page fit, Manage button reachable', async () => {
    await page.goto(`${BASE}/login`); await page.fill('#l-email', 'ngo1@athar.test'); await page.fill('#l-password', PW);
    await page.click('form button[type=submit]'); await page.waitForURL(/\/ngo$/);
    await page.waitForSelector('.org-table'); await noSideScroll('/ngo');
    const btn = page.locator('.org-table a:has-text("Manage")').first();
    const box = await btn.boundingBox(); must(box && box.x + box.width <= 375, 'Manage button is off-screen');
    await btn.click(); await page.waitForSelector('#plan-heading'); await noSideScroll('manage page');
    await page.click('.navbar-toggler'); await page.waitForSelector('#main-menu.show');
  });
  await check('phone: admin page fits the screen', async () => {
    const { ctx: c2, page: p2 } = await newPage(375, 812);
    await p2.goto(`${BASE}/login`); await p2.fill('#l-email', 'admin@athar.test'); await p2.fill('#l-password', PW);
    await p2.click('form button[type=submit]'); await p2.waitForURL(/\/admin$/); await p2.waitForSelector('.org-table');
    must(!(await p2.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), '/admin scrolls sideways');
    await c2.close();
  });
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
if (errors.length) { console.log(`\n${errors.length} browser error(s):`); for (const e of [...new Set(errors)]) console.log('  ' + e); }
process.exit(failed || errors.length ? 1 : 0);
