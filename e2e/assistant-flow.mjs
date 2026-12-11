/*
 * Click-through of the "Ask Athar" assistant in a real browser, as visitors, volunteers and organisations use it.
 * Run against a freshly seeded database: CLIENT_URL=http://localhost:4000 node e2e/assistant-flow.mjs
 * It signs a demo volunteer up and cancels again, so on a shared site reset the demo data afterwards.
 */
import { createRequire } from 'module';
const require = createRequire(process.env.PLAYWRIGHT_NODE_PATH || '/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const BASE = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
const PW = 'Demo-Pass-123';
const SHOTS = process.env.SHOTS_DIR || '';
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
const panel = (page) => page.locator('section.asst-panel');
async function openChat(page) {
  if (await panel(page).count()) return;
  await page.click('button.asst-launcher');
  await panel(page).waitFor();
}
/* Sends a message and waits for the assistant's answer to it. */
async function say(page, text) {
  const before = await page.locator('.asst-msg-bot').count();
  await page.fill('#asst-input', text);
  await page.press('#asst-input', 'Enter');
  await page.waitForFunction((n) => document.querySelectorAll('.asst-msg-bot').length > n && !document.querySelector('.asst-typing'), before);
  return page.locator('.asst-msg-bot').last();
}
async function clickAndWait(page, locator) {
  const before = await page.locator('.asst-msg-bot').count();
  await locator.click();
  await page.waitForFunction((n) => document.querySelectorAll('.asst-msg-bot').length > n && !document.querySelector('.asst-typing'), before);
  return page.locator('.asst-msg-bot').last();
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/* ---------------- Visitor ---------------- */
{
  const { ctx, page } = await newPage();
  await check('visitor: the "Ask Athar" button is on every public page and opens the assistant', async () => {
    for (const path of ['/', '/about']) {
      await page.goto(`${BASE}${path}`);
      await page.waitForSelector('button.asst-launcher');
    }
    await page.goto(BASE);
    await openChat(page);
    must(await page.locator('#asst-title').innerText() === 'ATHAR assistant', 'title missing');
    must((await page.locator('.asst-chip').count()) >= 3, 'no suggested replies');
  });
  await check('visitor: a typed request returns matching activity cards with a score and reasons', async () => {
    const msg = await say(page, 'teaching in Giza');
    const cards = msg.locator('.asst-card');
    must(await cards.count() >= 1, 'no cards');
    must(/maths tutoring/i.test(await cards.first().innerText()), 'tutoring activity not first');
    must(await cards.first().locator('.asst-score').count() === 1, 'no score');
    must(await cards.first().locator('.asst-reasons li').count() >= 1, 'no reasons');
    await shot(page, 'assistant-visitor-search');
  });
  await check('visitor: a suggested reply works, and the conversation survives navigating to an activity', async () => {
    const msg = await clickAndWait(page, page.locator('.asst-chip', { hasText: 'Online only' }));
    must(/online/i.test(await msg.innerText()), 'online refinement not shown');
    const count = await page.locator('.asst-msg').count();
    await msg.locator('.asst-card a', { hasText: 'Details' }).first().click();
    await page.waitForURL(/\/opportunities\//);
    if (!(await panel(page).count())) await openChat(page);
    must(await page.locator('.asst-msg').count() === count, 'conversation lost after navigation');
  });
  await check('visitor: "Sign me up" asks to log in and does not book', async () => {
    await say(page, 'medical in Alexandria');
    const msg = await clickAndWait(page, page.locator('.asst-msg-bot').last().locator('button', { hasText: /Sign me up|Join waitlist/ }).first());
    must(/log in/i.test(await msg.innerText()), 'no login prompt');
    must(await msg.locator('a', { hasText: 'Log in' }).count() === 1, 'no login link');
  });
  await check('visitor: Escape closes the assistant and focus returns to the button', async () => {
    await page.focus('#asst-input');
    await page.keyboard.press('Escape');
    await page.waitForSelector('button.asst-launcher');
    must(await page.evaluate(() => document.activeElement?.classList.contains('asst-launcher')), 'focus not returned');
  });
  await check('visitor -> volunteer: after logging in, the same conversation is still there', async () => {
    await openChat(page);
    const count = await page.locator('.asst-msg').count();
    await page.keyboard.press('Escape');
    await login(page, 'vol13@athar.test');
    await openChat(page);
    must(await page.locator('.asst-msg').count() === count, `conversation not kept (${await page.locator('.asst-msg').count()} vs ${count})`);
  });
  await ctx.close();
}

/* ---------------- Volunteer ---------------- */
{
  const { ctx, page } = await newPage();
  await login(page, 'vol13@athar.test');
  let code = '';
  let title = '';
  await check('volunteer: personalised suggestions, then sign-up from a card after confirming transport', async () => {
    await page.goto(`${BASE}/my-activities`);
    await page.waitForSelector('h1');
    const listBefore = await page.locator('main').innerText();
    await openChat(page);
    const found = await say(page, 'find activities for me');
    const first = found.locator('.asst-card').first();
    title = (await first.locator('.asst-card-title').innerText()).trim();
    must(!listBefore.includes(title), 'suggested an activity already joined');
    const ask = await clickAndWait(page, first.locator('button', { hasText: /Sign me up|Join waitlist/ }));
    must(/Sign you up for/.test(await ask.innerText()), 'no confirmation question');
    const done = await clickAndWait(page, ask.locator('.asst-chip').first());
    const text = await done.innerText();
    must(/You are (confirmed|on the waitlist)/.test(text), `not booked: ${text}`);
    code = /ATH-[A-Z0-9]{6}/.exec(text)?.[0];
    must(code, 'no registration code');
    await shot(page, 'assistant-volunteer-joined');
  });
  await check('volunteer: the open My activities page updates by itself after the assistant books', async () => {
    await page.waitForFunction((t) => document.querySelector('main').innerText.includes(t), title, { timeout: 8000 });
  });
  await check('volunteer: "what am I signed up for?" lists it with the same code', async () => {
    const msg = await say(page, 'what am I signed up for?');
    must((await msg.innerText()).includes(code), 'code not listed');
  });
  await check('volunteer: cancel from the card, after a yes', async () => {
    const list = page.locator('.asst-msg-bot').last();
    const card = list.locator('.asst-card', { hasText: title });
    const ask = await clickAndWait(page, card.locator('button', { hasText: 'Cancel' }));
    must(/^Cancel your/.test((await ask.locator('.asst-bubble').innerText()).trim()), 'no cancel confirmation');
    const done = await clickAndWait(page, ask.locator('.asst-chip', { hasText: 'Yes, cancel it' }));
    must(/Cancelled your place/.test(await done.innerText()), 'not cancelled');
    await page.waitForFunction((t) => !document.querySelector('main').innerText.includes(t), title, { timeout: 8000 });
  });
  await check('volunteer: Arabic request is understood and shown right-to-left', async () => {
    const msg = await say(page, 'عايز اتطوع في اسكندرية');
    must(await msg.locator('.asst-card').count() >= 1, 'no cards for Arabic');
    must(await page.locator('.asst-msg-user .asst-bubble').last().getAttribute('dir') === 'auto', 'no dir=auto');
  });
  await check('volunteer: logging out clears the conversation', async () => {
    await page.keyboard.press('Escape');
    await page.locator('nav').getByRole('button', { name: /log out/i }).first().click().catch(async () => {
      await page.click('.navbar-toggler'); await page.locator('nav').getByRole('button', { name: /log out/i }).first().click();
    });
    await page.waitForTimeout(800);
    await openChat(page);
    must(await page.locator('.asst-msg').count() === 1, 'old messages still shown after logout');
  });
  await ctx.close();
}

/* ---------------- Organisation ---------------- */
{
  const { ctx, page } = await newPage();
  await login(page, 'ngo1@athar.test');
  await check('organisation: forecast of its own activities with a probability and advice', async () => {
    await openChat(page);
    const msg = await clickAndWait(page, page.locator('.asst-chip', { hasText: 'How are my activities doing?' }));
    const cards = msg.locator('.asst-card');
    must(await cards.count() >= 1, 'no forecast cards');
    must(/% chance of enough volunteers/.test(await cards.first().innerText()), 'no probability');
    must(await cards.first().locator('a', { hasText: 'Manage' }).count() === 1, 'no manage link');
    await shot(page, 'assistant-ngo-forecast');
  });
  await check('organisation: cannot sign up through the assistant', async () => {
    const msg = await say(page, 'find teaching');
    must(await msg.locator('button', { hasText: 'Sign me up' }).count() === 0, 'NGO sees sign-up buttons');
  });
  await ctx.close();
}

/* ---------------- Phone ---------------- */
{
  const { ctx, page } = await newPage(390, 844);
  await check('phone: the assistant fills the screen, the input stays visible, and a link closes it', async () => {
    await page.goto(BASE);
    await openChat(page);
    const box = await panel(page).boundingBox();
    must(box.width >= 389 && box.height >= 840, `panel not full-screen (${box.width}x${box.height})`);
    const msg = await say(page, 'online activities');
    const input = await page.locator('#asst-input').boundingBox();
    must(input.y + input.height <= 844, 'input pushed off-screen');
    const overflow = await page.evaluate(() => document.querySelector('.asst-log').scrollWidth > document.querySelector('.asst-log').clientWidth + 1);
    must(!overflow, 'conversation scrolls sideways');
    await shot(page, 'assistant-phone');
    await msg.locator('.asst-card a', { hasText: 'Details' }).first().click();
    await page.waitForURL(/\/opportunities\//);
    await page.waitForSelector('button.asst-launcher');
  });
  await check('phone: the button is hidden on the login page so it does not cover the form', async () => {
    await page.goto(`${BASE}/login`);
    await page.waitForSelector('#l-email');
    must(await page.locator('button.asst-launcher').count() === 0, 'launcher shown on login');
  });
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} assistant checks passed`);
if (errors.length) { console.log('\nBrowser errors:'); errors.forEach((e) => console.log(`  ${e}`)); }
else console.log('No browser errors.');
process.exit(failed || errors.length ? 1 : 0);
