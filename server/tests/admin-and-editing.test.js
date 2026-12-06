/* Admin organisation review, NGO organisation details, activity editing and status rules, volunteer sign-up editing. */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcrypt';
import { activityBody, client, signup, startServer, tokenFrom } from './helpers.js';

let ctx; let call; let admin; let ngo; let ngoOrgId;

before(async () => {
  ctx = await startServer(); call = client(ctx.base);
  const hash = await bcrypt.hash('Admin-pass-123', 4);
  await ctx.pool.query(`INSERT INTO users (email, password_hash, full_name, role) VALUES ('admin-test@test.example', $1, 'Test Admin', 'admin')`, [hash]);
  const res = await call('POST', '/api/auth/login', { body: { email: 'admin-test@test.example', password: 'Admin-pass-123' } });
  admin = { token: tokenFrom(res) };
  ngo = await signup(call, 'ngo');
  ngoOrgId = (await ctx.pool.query('SELECT id FROM organizations WHERE owner_id = $1', [ngo.user.id])).rows[0].id;
});
after(() => ctx.close());

describe('admin: organisation review', () => {
  it('lists every organisation with its owner and counts, unverified first, for admins only', async () => {
    await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody() });
    const res = await call('GET', '/api/organizations', { token: admin.token });
    assert.equal(res.status, 200);
    const mine = res.body.data.find((o) => o.id === ngoOrgId);
    assert.ok(mine, 'the new organisation is listed');
    assert.equal(mine.verified, false);
    assert.equal(mine.owner.email, ngo.user.email);
    assert.equal(mine.activityCount, 1);
    assert.equal(mine.upcomingCount, 1);
    const flags = res.body.data.map((o) => o.verified);
    assert.deepEqual(flags, [...flags].sort((a, b) => Number(a) - Number(b)), 'unverified organisations come first');

    const volunteer = await signup(call);
    assert.equal((await call('GET', '/api/organizations', { token: volunteer.token })).status, 403);
    assert.equal((await call('GET', '/api/organizations', { token: ngo.token })).status, 403);
    assert.equal((await call('GET', '/api/organizations')).status, 401);
  });

  it('verifies and un-verifies an organisation; NGOs cannot verify themselves', async () => {
    assert.equal((await call('PATCH', `/api/organizations/${ngoOrgId}/verify`, { token: ngo.token, body: { verified: true } })).status, 403);
    const on = await call('PATCH', `/api/organizations/${ngoOrgId}/verify`, { token: admin.token, body: { verified: true } });
    assert.equal(on.status, 200); assert.equal(on.body.organization.verified, true); assert.ok(on.body.organization.verifiedAt);
    const off = await call('PATCH', `/api/organizations/${ngoOrgId}/verify`, { token: admin.token, body: { verified: false } });
    assert.equal(off.body.organization.verified, false); assert.equal(off.body.organization.verifiedAt, null);
  });
});

describe('NGO: organisation details', () => {
  it('updates name, contact email and city, and refuses a name another organisation uses', async () => {
    const res = await call('PATCH', '/api/organizations/me', { token: ngo.token, body: { name: 'Renamed Test Org', contactEmail: 'contact@renamed.example', city: 'Giza' } });
    assert.equal(res.status, 200);
    const me = await call('GET', '/api/organizations/me', { token: ngo.token });
    assert.equal(me.body.organization.name, 'Renamed Test Org');
    assert.equal(me.body.organization.city, 'Giza');
    const other = await signup(call, 'ngo');
    const clash = await call('PATCH', '/api/organizations/me', { token: other.token, body: { name: 'renamed test org' } });
    assert.equal(clash.status, 409); assert.equal(clash.body.error.code, 'ORG_NAME_TAKEN');
    const bad = await call('PATCH', '/api/organizations/me', { token: ngo.token, body: { contactEmail: 'not-an-email' } });
    assert.equal(bad.status, 400);
  });
});

describe('NGO: editing activities and closing them', () => {
  it('edits the details of an open activity', async () => {
    const opp = (await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody() })).body.opportunity;
    const res = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { title: 'Pack and label meal boxes (edited)', venue: 'New hall, Heliopolis', requiredSkills: ['Photography'], urgent: true } });
    assert.equal(res.status, 200);
    const read = (await call('GET', `/api/opportunities/${opp.id}`)).body.opportunity;
    assert.equal(read.title, 'Pack and label meal boxes (edited)');
    assert.equal(read.venue, 'New hall, Heliopolis');
    assert.deepEqual(read.requiredSkills, ['Photography']);
    assert.equal(read.urgent, true);
  });

  it('marks an activity completed only after it has started, and then refuses further changes', async () => {
    const opp = (await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody() })).body.opportunity;
    const early = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { status: 'completed' } });
    assert.equal(early.status, 409); assert.equal(early.body.error.code, 'NOT_STARTED');
    await ctx.pool.query(`UPDATE opportunities SET starts_at = now() - interval '2 hours' WHERE id = $1`, [opp.id]);
    const done = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { status: 'completed' } });
    assert.equal(done.status, 200); assert.equal(done.body.opportunity.status, 'completed');
    for (const body of [{ title: 'Trying to edit a completed activity' }, { status: 'open' }]) {
      const r = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body });
      assert.equal(r.status, 409); assert.equal(r.body.error.code, 'ACTIVITY_CLOSED');
    }
  });

  it('keeps a cancelled activity cancelled', async () => {
    const opp = (await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody() })).body.opportunity;
    assert.equal((await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { status: 'cancelled' } })).status, 200);
    const reopen = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { status: 'open' } });
    assert.equal(reopen.status, 409); assert.equal(reopen.body.error.code, 'ACTIVITY_CLOSED');
  });
});

describe('volunteer: editing a sign-up', () => {
  it('changes transport and note on an active sign-up; nobody else can', async () => {
    const opp = (await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody() })).body.opportunity;
    const v = await signup(call); const other = await signup(call);
    const reg = (await call('POST', `/api/opportunities/${opp.id}/registrations`, { token: v.token, body: { transport: 'own' } })).body.registration;
    const res = await call('PATCH', `/api/registrations/${reg.id}`, { token: v.token, body: { transport: 'public', notes: 'Arriving by metro' } });
    assert.equal(res.status, 200); assert.equal(res.body.registration.transport, 'public'); assert.equal(res.body.registration.notes, 'Arriving by metro');
    const mine = (await call('GET', '/api/registrations/me', { token: v.token })).body.data.find((r) => r.id === reg.id);
    assert.equal(mine.transport, 'public');
    assert.equal((await call('PATCH', `/api/registrations/${reg.id}`, { token: other.token, body: { notes: 'hijack' } })).status, 403);
    assert.equal((await call('PATCH', `/api/registrations/${reg.id}`, { token: v.token, body: { transport: 'teleport' } })).status, 400);
  });
});

describe('partial updates keep the fields they do not mention', () => {
  it('changing only the capacity keeps Smart Fill, urgency, skills and mode', async () => {
    const opp = (await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody({ smartFill: true, urgent: true, requiredSkills: ['Medical'], mode: 'Online' }) })).body.opportunity;
    const res = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { capacity: 9 } });
    assert.equal(res.status, 200);
    const o = res.body.opportunity;
    assert.equal(o.capacity, 9);
    assert.equal(o.smartFill, true); assert.equal(o.urgent, true);
    assert.deepEqual(o.requiredSkills, ['Medical']); assert.equal(o.mode, 'Online');
  });

  it('editing only the title keeps everything else', async () => {
    const opp = (await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody({ smartFill: true, urgent: true }) })).body.opportunity;
    const o = (await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { title: 'A new title for this activity' } })).body.opportunity;
    assert.equal(o.title, 'A new title for this activity');
    assert.equal(o.smartFill, true); assert.equal(o.urgent, true); assert.equal(o.capacity, opp.capacity);
  });
});
