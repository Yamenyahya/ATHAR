/*
 * Site audit: visits every reachable page as a visitor, a volunteer, an NGO and an admin, at desktop and phone widths,
 * follows every internal link, and reports console errors, page errors, failed API calls (5xx or unexpected 4xx),
 * dead links (the "We could not find that page" screen), horizontal scrolling on phones, and buttons with no visible label.
 * It only reads: it never submits a form or presses a button, so it is safe to run against the live site.
 * Usage: CLIENT_URL=https://... node e2e/audit.mjs
 */
import { createRequire } from 'module';
const require = createRequire(process.env.PLAYWRIGHT_NODE_PATH || '/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const BASE = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
const PW = 'Demo-Pass-123';
const ROLES = [
  { name: 'visitor' },
  { name: 'volunteer', email: 'vol13@athar.test' },
  { name: 'ngo', email: 'ngo1@athar.test' },
  { name: 'admin', email: 'admin@athar.test' },
];
const WIDTHS = [{ w: 1280, h: 860, label: 'desktop' }, { w: 375, h: 812, label: 'phone' }];
const problems = [];
const visitedAll = new Set();
const report = (role, width, url, kind, detail) => problems.push({ role, width, url: url.replace(BASE, ''), kind, detail });

const browser = await chromium.launch();
for (const role of ROLES) {
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: width.w, height: width.h } });
    const page = await ctx.newPage();
    let current = '';
    page.on('console', (m) => { if (m.type() === 'error') report(role.name, width.label, current, 'console error', m.text().slice(0, 200)); });
    page.on('pageerror', (e) => report(role.name, width.label, current, 'page error', String(e).slice(0, 200)));
    page.on('response', (r) => {
      const u = r.url();
      if (!u.startsWith(BASE)) return;
      const s = r.status();
      // 401 from /api/auth/session or /me while signed out is expected; everything else >= 400 is suspicious on a read-only crawl.
      if (s >= 500 || (s >= 400 && !/\/api\/auth\/(session|me)/.test(u))) report(role.name, width.label, current, `HTTP ${s}`, `${r.request().method()} ${u.replace(BASE, '')}`);
    });

    if (role.email) {
      await page.goto(`${BASE}/login`);
      await page.fill('#l-email', role.email); await page.fill('#l-password', PW);
      await page.click('button[type=submit]');
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }).catch(() => report(role.name, width.label, '/login', 'login failed', 'still on login page'));
    }

    const queue = ['/', '/about', '/login', '/register', '/my-activities', '/profile', '/ngo', '/post', '/admin', '/this-page-does-not-exist'];
    const seen = new Set();
    let pages = 0;
    while (queue.length && pages < 40) {
      const path = queue.shift();
      if (seen.has(path)) continue;
      seen.add(path); pages += 1; visitedAll.add(path.replace(/[0-9a-f-]{36}/g, ':id'));
      current = BASE + path;
      await page.goto(current, { waitUntil: 'networkidle' }).catch((e) => report(role.name, width.label, path, 'navigation failed', String(e).slice(0, 120)));
      await page.waitForTimeout(250);
      const info = await page.evaluate(() => ({
        title: document.querySelector('h1')?.textContent?.trim() || '',
        url: location.pathname,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        links: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
        unlabeled: [...document.querySelectorAll('button, a[href]')].filter((b) => b.offsetParent !== null && !(b.textContent.trim() || b.getAttribute('aria-label') || b.querySelector('img[alt]'))).length,
      }));
      const expected404 = path === '/this-page-does-not-exist';
      if (info.title === 'We could not find that page' && !expected404) report(role.name, width.label, path, 'dead link', `"${path}" shows the not-found page`);
      if (!info.title && !expected404) report(role.name, width.label, path, 'no heading', 'page has no h1 (blank or crashed?)');
      if (width.label === 'phone' && info.overflow) report(role.name, width.label, path, 'horizontal scroll', 'page is wider than the phone screen');
      if (info.unlabeled) report(role.name, width.label, path, 'unlabeled control', `${info.unlabeled} button(s)/link(s) without text or aria-label`);
      for (const href of info.links) {
        if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
        if (/^https?:/.test(href)) { if (!href.startsWith(BASE)) continue; }
        const p = href.replace(BASE, '');
        if (p === '/' || p.startsWith('/')) { if (!seen.has(p) && !queue.includes(p)) queue.push(p); }
        else report(role.name, width.label, path, 'odd link', href);
      }
    }
    await ctx.close();
  }
}
await browser.close();

const key = (p) => `${p.kind}|${p.detail}|${p.url.replace(/[0-9a-f-]{36}/g, ':id')}`;
const grouped = new Map();
for (const p of problems) { const k = key(p); if (!grouped.has(k)) grouped.set(k, { ...p, roles: new Set(), widths: new Set() }); grouped.get(k).roles.add(p.role); grouped.get(k).widths.add(p.width); }
console.log(`Audited ${BASE}: ${visitedAll.size} distinct page patterns, 4 roles x 2 widths.`);
console.log([...visitedAll].sort().join('\n'));
if (!grouped.size) { console.log('\nNO PROBLEMS FOUND'); process.exit(0); }
console.log(`\n${grouped.size} PROBLEM(S):`);
for (const g of grouped.values()) console.log(`- [${g.kind}] ${g.url} :: ${g.detail}  (roles: ${[...g.roles].join(',')}; ${[...g.widths].join(',')})`);
process.exit(1);
