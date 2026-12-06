/* Deployment mode: the API also serves the built React app from CLIENT_DIST on the same origin. */
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

const dist = mkdtempSync(path.join(tmpdir(), 'athar-dist-'));
writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>ATHAR</title><div id="root"></div>');
mkdirSync(path.join(dist, 'assets'));
writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log("ok")');
process.env.CLIENT_DIST = dist;

const { startServer } = await import('./helpers.js');

describe('deployment: website and API on one origin', () => {
  let ctx;
  before(async () => { ctx = await startServer(); });
  after(async () => { await ctx.close(); });

  it('serves the React app, its assets and client-side routes', async () => {
    const home = await fetch(`${ctx.base}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /<div id="root">/);
    const deep = await fetch(`${ctx.base}/ngo/activities/123`);
    assert.equal(deep.status, 200);
    assert.match(deep.headers.get('content-type'), /text\/html/);
    const asset = await fetch(`${ctx.base}/assets/app.js`);
    assert.equal(asset.status, 200);
  });

  it('keeps JSON errors for unknown API routes and still answers the API', async () => {
    const res = await fetch(`${ctx.base}/api/does-not-exist`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, 'NOT_FOUND');
    assert.equal((await fetch(`${ctx.base}/api/health`)).status, 200);
  });
});
