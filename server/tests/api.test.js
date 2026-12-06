import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { activityBody, client, signup, startServer, tokenFrom } from './helpers.js';

let ctx; let call; let ngo; let ngo2; let vol;
before(async () => { ctx = await startServer(); call = client(ctx.base); ngo = await signup(call, 'ngo'); ngo2 = await signup(call, 'ngo'); vol = await signup(call, 'volunteer'); });
after(() => ctx.close());

describe('authentication', () => {
  it('rejects weak passwords and bad emails with field details (400)', async () => {
    const res = await call('POST', '/api/auth/register', { body: { email: 'nope', password: 'short', fullName: 'Ab', role: 'volunteer' } });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.ok(res.body.error.details.length >= 3);
  });
  it('rejects a duplicate email (409)', async () => {
    const res = await call('POST', '/api/auth/register', { body: { email: vol.user.email, password: 'Passw0rd-test', fullName: 'Someone Else', role: 'volunteer' } });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'EMAIL_TAKEN');
  });
  it('never returns or stores plain passwords', async () => {
    assert.ok(!JSON.stringify(vol.user).includes('password'));
    const { rows } = await ctx.pool.query('SELECT password_hash FROM users WHERE id = $1', [vol.user.id]);
    assert.match(rows[0].password_hash, /^\$2[aby]\$/); // bcrypt hash
    assert.ok(!rows[0].password_hash.includes('Passw0rd'));
  });
  it('gives the same error for a wrong password and an unknown email (401)', async () => {
    const a = await call('POST', '/api/auth/login', { body: { email: vol.user.email, password: 'Wrong-pass1' } });
    const b = await call('POST', '/api/auth/login', { body: { email: 'ghost@test.example', password: 'Wrong-pass1' } });
    assert.equal(a.status, 401); assert.equal(b.status, 401);
    assert.equal(a.body.error.message, b.body.error.message);
  });
  it('logs in with an httpOnly cookie and reads /me', async () => {
    const res = await call('POST', '/api/auth/login', { body: { email: vol.user.email, password: 'Passw0rd-test' } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('set-cookie'), /HttpOnly/i);
    const me = await call('GET', '/api/auth/me', { headers: { Cookie: `athar_token=${tokenFrom(res)}` } });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, vol.user.email);
  });
  it('logout revokes the token everywhere (401 afterwards)', async () => {
    const who = await signup(call, 'volunteer');
    assert.equal((await call('GET', '/api/auth/me', { token: who.token })).status, 200);
    assert.equal((await call('POST', '/api/auth/logout', { token: who.token })).status, 204);
    const after = await call('GET', '/api/auth/me', { token: who.token });
    assert.equal(after.status, 401);
  });
  it('rejects tampered and missing tokens (401)', async () => {
    assert.equal((await call('GET', '/api/auth/me')).status, 401);
    assert.equal((await call('GET', '/api/auth/me', { token: `${vol.token}x` })).status, 401);
  });
});

describe('authorization (rejected requests)', () => {
  it('anonymous users cannot post an activity (401)', async () => {
    assert.equal((await call('POST', '/api/opportunities', { body: activityBody() })).status, 401);
  });
  it('volunteers cannot post an activity (403)', async () => {
    assert.equal((await call('POST', '/api/opportunities', { token: vol.token, body: activityBody() })).status, 403);
  });
  it('an NGO cannot edit or delete another NGO\'s activity (403)', async () => {
    const created = await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody() });
    const id = created.body.opportunity.id;
    assert.equal((await call('PATCH', `/api/opportunities/${id}`, { token: ngo2.token, body: { title: 'Hijacked title here' } })).status, 403);
    assert.equal((await call('DELETE', `/api/opportunities/${id}`, { token: ngo2.token })).status, 403);
  });
  it('rejects requests from an unexpected browser origin (403)', async () => {
    const res = await call('POST', '/api/auth/login', { body: { email: vol.user.email, password: 'Passw0rd-test' }, headers: { Origin: 'https://evil.example' } });
    assert.equal(res.status, 403);
  });
});

describe('opportunities CRUD, validation and persistence', () => {
  let id;
  it('creates an activity (201) and validates input on the server (400)', async () => {
    const bad = await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody({ capacity: 0, startsAt: '2020-01-01T10:00:00Z', cause: 'Sports' }) });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.error.details.some((d) => d.field === 'capacity'));
    const ok = await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody() });
    assert.equal(ok.status, 201);
    id = ok.body.opportunity.id;
    assert.equal(ok.body.opportunity.spotsLeft, 3);
  });
  it('reads one and lists with filters (public)', async () => {
    assert.equal((await call('GET', `/api/opportunities/${id}`)).status, 200);
    const list = await call('GET', '/api/opportunities?city=Cairo&cause=Food&q=meal');
    assert.ok(list.body.data.some((o) => o.id === id));
    const none = await call('GET', '/api/opportunities?city=Giza');
    assert.ok(!none.body.data.some((o) => o.id === id));
  });
  it('treats search text as data, not SQL (injection attempt)', async () => {
    const res = await call('GET', `/api/opportunities?q=${encodeURIComponent("'; DROP TABLE users; --")}`);
    assert.equal(res.status, 200);
    const { rows } = await ctx.pool.query('SELECT count(*)::int AS n FROM users');
    assert.ok(rows[0].n > 0);
  });
  it('escapes LIKE wildcards in search text (a literal % matches nothing here)', async () => {
    const res = await call('GET', `/api/opportunities?q=${encodeURIComponent('100%')}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 0);
  });
  it('rejects a malformed id (400) and an unknown id (404)', async () => {
    assert.equal((await call('GET', '/api/opportunities/not-a-uuid')).status, 400);
    assert.equal((await call('GET', '/api/opportunities/00000000-0000-4000-8000-000000000000')).status, 404);
  });
  it('updates (200) and the change is visible on the next read', async () => {
    const res = await call('PATCH', `/api/opportunities/${id}`, { token: ngo.token, body: { title: 'Pack and label meal boxes today', capacity: 5, urgent: true } });
    assert.equal(res.status, 200);
    const again = await call('GET', `/api/opportunities/${id}`);
    assert.equal(again.body.opportunity.title, 'Pack and label meal boxes today');
    assert.equal(again.body.opportunity.capacity, 5);
  });
  it('data persists across a server restart (new process, new pool, same database)', async () => {
    const restarted = await startServer({ reset: false });
    const res = await client(restarted.base)('GET', `/api/opportunities/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.opportunity.title, 'Pack and label meal boxes today');
    await restarted.close();
  });
  it('refuses to delete an activity that has registrations (409), then deletes an empty one (204)', async () => {
    const v = await signup(call, 'volunteer');
    assert.equal((await call('POST', `/api/opportunities/${id}/registrations`, { token: v.token, body: {} })).status, 201);
    const blocked = await call('DELETE', `/api/opportunities/${id}`, { token: ngo.token });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.error.code, 'HAS_REGISTRATIONS');
    const empty = await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody({ title: 'A different empty activity' }) });
    assert.equal((await call('DELETE', `/api/opportunities/${empty.body.opportunity.id}`, { token: ngo.token })).status, 204);
    assert.equal((await call('GET', `/api/opportunities/${empty.body.opportunity.id}`)).status, 404);
  });
});

describe('error handling', () => {
  it('returns JSON 404 for unknown routes and 400 for broken JSON, without stack traces', async () => {
    const nf = await call('GET', '/api/nothing-here');
    assert.equal(nf.status, 404);
    const res = await fetch(`${ctx.base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' });
    assert.equal(res.status, 400);
    const text = await res.text();
    assert.ok(!/at .*\.js:\d+/.test(text), 'no stack trace in response');
  });
  it('sends security headers and no X-Powered-By', async () => {
    const res = await call('GET', '/api/health');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.ok(res.headers.get('x-content-type-options'));
    assert.ok(res.headers.get('x-request-id'));
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });
});
