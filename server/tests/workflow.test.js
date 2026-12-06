import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { activityBody, client, inDays, signup, startServer } from './helpers.js';

let ctx; let call; let ngo; let orgId;
const make = async (overrides) => (await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody(overrides) })).body.opportunity;
const join = (token, id, body = {}) => call('POST', `/api/opportunities/${id}/registrations`, { token, body });

before(async () => {
  ctx = await startServer(); call = client(ctx.base); ngo = await signup(call, 'ngo');
  orgId = (await ctx.pool.query('SELECT id FROM organizations WHERE owner_id = $1', [ngo.user.id])).rows[0].id;
});
after(() => ctx.close());

/* Gives a volunteer an attendance record by inserting history on shared completed activities. */
const pastIds = [];
async function addHistory(userId, { attended = 0, noShow = 0 }) {
  const need = attended + noShow;
  while (pastIds.length < need) {
    const o = await ctx.pool.query(
      `INSERT INTO opportunities (organization_id, title, description, cause, city, venue, starts_at, duration_hours, capacity, status)
       VALUES ($1, 'Completed history activity', 'Completed activity used for attendance history in tests.', 'Food', 'Cairo', 'Old venue', now() - interval '30 days', 2, 500, 'completed') RETURNING id`, [orgId]);
    pastIds.push(o.rows[0].id);
  }
  const ids = pastIds.slice(0, need);
  const statuses = [...Array(attended).fill('attended'), ...Array(noShow).fill('no_show')];
  await ctx.pool.query(
    `INSERT INTO registrations (opportunity_id, user_id, status, code)
     SELECT o, $1, s, 'ATH-' || substr(md5(random()::text || o::text), 1, 8) FROM unnest($2::uuid[], $3::text[]) AS t(o, s)`,
    [userId, ids, statuses],
  );
}

describe('registration, waitlist and promotion', () => {
  it('confirms until capacity, then waitlists, and promotes automatically after a cancellation', async () => {
    const opp = await make({ capacity: 2 });
    const [a, b, c] = [await signup(call), await signup(call), await signup(call)];
    const ra = await join(a.token, opp.id, { transport: 'own', notes: 'Happy to help' });
    assert.equal(ra.status, 201); assert.equal(ra.body.registration.status, 'confirmed');
    assert.equal((await join(b.token, opp.id)).body.registration.status, 'confirmed');
    const rc = await join(c.token, opp.id);
    assert.equal(rc.body.registration.status, 'waitlisted');
    assert.equal(rc.body.decision.reason, 'full');

    const cancel = await call('DELETE', `/api/registrations/${ra.body.registration.id}`, { token: a.token });
    assert.equal(cancel.status, 200); assert.equal(cancel.body.promotedCount, 1);

    const mine = await call('GET', '/api/registrations/me', { token: c.token });
    assert.equal(mine.body.data[0].status, 'confirmed');
    const events = await call('GET', `/api/registrations/${rc.body.registration.id}/events`, { token: c.token });
    assert.deepEqual(events.body.data.map((e) => e.event), ['waitlisted', 'promoted']);
    assert.equal(events.body.data[1].detail.reason, 'spot_freed_by_cancellation');
  });

  it('rejects duplicate sign-ups (409) and sign-ups for cancelled or missing activities', async () => {
    const opp = await make({ capacity: 5 });
    const v = await signup(call);
    assert.equal((await join(v.token, opp.id)).status, 201);
    const dup = await join(v.token, opp.id);
    assert.equal(dup.status, 409); assert.equal(dup.body.error.code, 'ALREADY_REGISTERED');
    assert.equal((await join(v.token, '00000000-0000-4000-8000-000000000000')).status, 404);
  });

  it('prevents double-booking overlapping activities (409), but allows back-to-back ones', async () => {
    const a = await make({ startsAt: inDays(6, 10), durationHours: 3 });
    const overlap = await make({ startsAt: inDays(6, 12), durationHours: 2 });
    const backToBack = await make({ startsAt: inDays(6, 13), durationHours: 2 });
    const v = await signup(call);
    assert.equal((await join(v.token, a.id)).body.registration.status, 'confirmed');
    const clash = await join(v.token, overlap.id);
    assert.equal(clash.status, 409); assert.equal(clash.body.error.code, 'TIME_CONFLICT');
    assert.equal((await join(v.token, backToBack.id)).status, 201);
  });

  it('keeps volunteers out of each other\'s registrations (403)', async () => {
    const opp = await make({ capacity: 5 });
    const [a, b] = [await signup(call), await signup(call)];
    const r = (await join(a.token, opp.id)).body.registration;
    assert.equal((await call('DELETE', `/api/registrations/${r.id}`, { token: b.token })).status, 403);
    assert.equal((await call('PATCH', `/api/registrations/${r.id}`, { token: b.token, body: { notes: 'hi' } })).status, 403);
    assert.equal((await call('GET', `/api/registrations/${r.id}/events`, { token: b.token })).status, 403);
    assert.equal((await call('PATCH', `/api/registrations/${r.id}`, { token: a.token, body: { notes: 'Updated note', transport: 'public' } })).status, 200);
  });

  it('applies business rules when the NGO edits an activity', async () => {
    const opp = await make({ capacity: 2 });
    const [a, b, c] = [await signup(call), await signup(call), await signup(call)];
    await join(a.token, opp.id); await join(b.token, opp.id); await join(c.token, opp.id);
    const low = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { capacity: 1 } });
    assert.equal(low.status, 409); assert.equal(low.body.error.code, 'CAPACITY_BELOW_CONFIRMED');
    const locked = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { startsAt: inDays(9) } });
    assert.equal(locked.body.error.code, 'TIME_LOCKED');
    const more = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { capacity: 3 } });
    assert.equal(more.status, 200); assert.equal(more.body.opportunity.confirmedCount, 3); // waitlisted volunteer promoted
    const cancelled = await call('PATCH', `/api/opportunities/${opp.id}`, { token: ngo.token, body: { status: 'cancelled' } });
    assert.equal(cancelled.status, 200);
    assert.equal((await join((await signup(call)).token, opp.id)).body.error.code, 'ACTIVITY_CLOSED');
    assert.equal((await call('GET', '/api/registrations/me', { token: a.token })).body.data.length, 0);
  });

  it('records attendance only for the owning NGO, only after the start, and it feeds reliability', async () => {
    const opp = await make({ capacity: 3 });
    const v = await signup(call, 'volunteer');
    const r = (await join(v.token, opp.id)).body.registration;
    const early = await call('PATCH', `/api/registrations/${r.id}`, { token: ngo.token, body: { status: 'attended' } });
    assert.equal(early.body.error.code, 'TOO_EARLY');
    await ctx.pool.query(`UPDATE opportunities SET starts_at = now() - interval '2 hours' WHERE id = $1`, [opp.id]);
    assert.equal((await call('PATCH', `/api/registrations/${r.id}`, { token: v.token, body: { status: 'attended' } })).status, 403);
    const other = await signup(call, 'ngo');
    assert.equal((await call('PATCH', `/api/registrations/${r.id}`, { token: other.token, body: { status: 'attended' } })).status, 403);
    assert.equal((await call('PATCH', `/api/registrations/${r.id}`, { token: ngo.token, body: { status: 'attended' } })).status, 200);
    const profile = await call('GET', '/api/profile', { token: v.token });
    assert.equal(profile.body.profile.reliability.attended, 1);
    assert.ok(profile.body.profile.reliability.probability > 0.7);
  });
});

describe('Smart Fill: attendance-aware overbooking', () => {
  it('accepts extra sign-ups when confirmed volunteers are likely to no-show, up to 125% of capacity', async () => {
    const opp = await make({ capacity: 4, smartFill: true });
    const results = [];
    for (let i = 0; i < 7; i += 1) {
      const v = await signup(call);
      await addHistory(v.user.id, { attended: 0, noShow: 6 }); // flaky: reliability 0.44
      const res = await join(v.token, opp.id);
      results.push({ status: res.body.registration.status, reason: res.body.decision.reason });
    }
    assert.deepEqual(results.slice(0, 4).map((r) => r.status), Array(4).fill('confirmed'));
    assert.equal(results[4].status, 'confirmed');
    assert.equal(results[4].reason, 'overbooked_to_cover_expected_no_shows');
    assert.equal(results[5].status, 'waitlisted');
    assert.equal(results[5].reason, 'overbook_limit_reached');
  });

  it('does not overbook when Smart Fill is off', async () => {
    const opp = await make({ capacity: 2, smartFill: false });
    const out = [];
    for (let i = 0; i < 3; i += 1) {
      const v = await signup(call);
      await addHistory(v.user.id, { noShow: 6 });
      out.push((await join(v.token, opp.id)).body.registration.status);
    }
    assert.deepEqual(out, ['confirmed', 'confirmed', 'waitlisted']);
  });

  it('gives the NGO a forecast with advice', async () => {
    const opp = await make({ capacity: 8, smartFill: true });
    for (let i = 0; i < 8; i += 1) { const v = await signup(call); await addHistory(v.user.id, { attended: 20 }); await join(v.token, opp.id); }
    const plan = (await call('GET', `/api/opportunities/${opp.id}/fill-plan`, { token: ngo.token })).body.plan;
    assert.equal(plan.confirmed, 8);
    assert.ok(plan.probabilityOfEnoughVolunteers > 0.3 && plan.probabilityOfEnoughVolunteers < 0.6);
    assert.ok(plan.additionalSignupsToReachTarget >= 1);
    assert.match(plan.advice, /Smart Fill/);
    const other = await signup(call, 'ngo');
    assert.equal((await call('GET', `/api/opportunities/${opp.id}/fill-plan`, { token: other.token })).status, 403);
  });
});

describe('recommendations', () => {
  it('ranks open activities with reasons, hides clashes, and needs a volunteer login', async () => {
    assert.equal((await call('GET', '/api/recommendations')).status, 401);
    assert.equal((await call('GET', '/api/recommendations', { token: ngo.token })).status, 403);
    const v = await signup(call, 'volunteer');
    await call('PATCH', '/api/profile', { token: v.token, body: { city: 'Cairo', skills: ['Teaching'], interests: ['Education'], availability: [{ weekday: 5, startHour: 8, endHour: 16 }] } });
    const teach = await make({ title: 'Teach maths to prep students', cause: 'Education', requiredSkills: ['Teaching'], startsAt: inDays(7, 9) });
    const other = await make({ title: 'Clean the riverbank this weekend', cause: 'Environment', city: 'Alexandria', startsAt: inDays(7, 9) });
    const res = await call('GET', '/api/recommendations?limit=20', { token: v.token });
    assert.equal(res.status, 200);
    const ids = res.body.data.map((r) => r.opportunity.id);
    assert.ok(ids.indexOf(teach.id) < ids.indexOf(other.id), 'skill, city and interest match ranks first');
    assert.ok(res.body.data.find((r) => r.opportunity.id === teach.id).reasons.some((t) => /Teaching/.test(t)));
    await join(v.token, teach.id);
    const after = await call('GET', '/api/recommendations?limit=20', { token: v.token });
    assert.ok(!after.body.data.some((r) => r.opportunity.id === teach.id), 'joined activity is not recommended again');
  });
});
