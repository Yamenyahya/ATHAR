/* Competing requests. These tests prove the transaction + row-lock design: no overbooking, no double-booking. */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { activityBody, client, inDays, signup, startServer } from './helpers.js';

let ctx; let call; let ngo;
const make = async (o) => (await call('POST', '/api/opportunities', { token: ngo.token, body: activityBody(o) })).body.opportunity;
const join = (token, id) => call('POST', `/api/opportunities/${id}/registrations`, { token, body: {} });
const counts = async (id) => (await ctx.pool.query(
  `SELECT count(*) FILTER (WHERE status = 'confirmed')::int AS confirmed, count(*) FILTER (WHERE status = 'waitlisted')::int AS waitlisted FROM registrations WHERE opportunity_id = $1`, [id])).rows[0];

before(async () => { ctx = await startServer(); call = client(ctx.base); ngo = await signup(call, 'ngo'); });
after(() => ctx.close());

describe('concurrency', () => {
  it('40 volunteers racing for 10 spots: exactly 10 confirmed, 30 waitlisted, no errors', async () => {
    const opp = await make({ capacity: 10 });
    const people = await Promise.all(Array.from({ length: 40 }, () => signup(call)));
    const results = await Promise.all(people.map((p) => join(p.token, opp.id)));
    assert.ok(results.every((r) => r.status === 201), 'every request succeeds');
    const c = await counts(opp.id);
    assert.deepEqual(c, { confirmed: 10, waitlisted: 30 });
  });

  it('the same volunteer racing for two overlapping activities gets exactly one', async () => {
    for (let round = 0; round < 5; round += 1) {
      const a = await make({ startsAt: inDays(8 + round, 10), durationHours: 3, capacity: 5 });
      const b = await make({ startsAt: inDays(8 + round, 11), durationHours: 3, capacity: 5 });
      const v = await signup(call);
      const [ra, rb] = await Promise.all([join(v.token, a.id), join(v.token, b.id)]);
      const statuses = [ra.status, rb.status].sort();
      assert.deepEqual(statuses, [201, 409], `round ${round}`);
      const confirmed = (await ctx.pool.query(`SELECT count(*)::int AS n FROM registrations WHERE user_id = $1 AND status = 'confirmed'`, [v.user.id])).rows[0].n;
      assert.equal(confirmed, 1);
    }
  });

  it('cancellations racing with new sign-ups never leave an activity overbooked', async () => {
    const opp = await make({ capacity: 3 });
    const first = await Promise.all(Array.from({ length: 3 }, () => signup(call)));
    const regs = [];
    for (const p of first) regs.push((await join(p.token, opp.id)).body.registration);
    const newcomers = await Promise.all(Array.from({ length: 12 }, () => signup(call)));
    await Promise.all([
      ...newcomers.map((p) => join(p.token, opp.id)),
      ...regs.map((r, i) => call('DELETE', `/api/registrations/${r.id}`, { token: first[i].token })),
    ]);
    const c = await counts(opp.id);
    assert.equal(c.confirmed, 3, 'capacity is filled again, never exceeded');
    assert.equal(c.confirmed + c.waitlisted, 12);
  });

  it('Smart Fill never exceeds 125% of capacity even under a burst', async () => {
    const opp = await make({ capacity: 8, smartFill: true });
    const people = await Promise.all(Array.from({ length: 30 }, () => signup(call)));
    await Promise.all(people.map((p) => join(p.token, opp.id)));
    const c = await counts(opp.id);
    assert.ok(c.confirmed <= 10, `confirmed ${c.confirmed} must be <= 10`);
    assert.ok(c.confirmed >= 8);
  });
});
