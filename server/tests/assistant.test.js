/* ATHAR assistant: language understanding (unit) and the conversation API (integration, real database). */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcrypt';
import { activityBody, client, inDays, signup, startServer, tokenFrom } from './helpers.js';

const { normalize, parse, editDistance } = await import('../src/assistant/nlu.js');

/* Saturday 12 December 2026, 12:00 in Cairo. */
const NOW = new Date('2026-12-12T10:00:00Z');

describe('assistant: language understanding', () => {
  it('normalises Arabic letter variants, diacritics and Arabic digits', () => {
    assert.equal(normalize('الإسكندرية'), 'الاسكندريه');
    assert.equal(normalize('مُسْتَشْفَى'), 'مستشفي');
    assert.equal(normalize('بعد ٥'), 'بعد 5');
    assert.equal(normalize('  Teaching,   in GIZA!! '), 'teaching in giza');
  });

  it('measures typos with transpositions', () => {
    assert.equal(editDistance('alexandria', 'alexandira'), 1);
    assert.equal(editDistance('teach', 'beach', 1), 1);
  });

  it('finds city, skill, cause, day and time of day, tolerating typos in long words', () => {
    const r = parse('find me teaching in Alexandira on saturday mornings', { now: NOW });
    assert.deepEqual(r.entities.cities, ['Alexandria']);
    assert.deepEqual(r.entities.skills, ['Teaching']);
    assert.deepEqual(r.entities.days, [6]);
    assert.deepEqual(r.entities.timeWindow, [6, 12]);
    assert.ok(r.intents.find > 0);
  });

  it('does not turn short words into other words (beach is not teach, Tuesdays is not Thursdays)', () => {
    const r = parse('beach cleanup on tuesdays', { now: NOW });
    assert.deepEqual(r.entities.skills, []);
    assert.deepEqual(r.entities.causes, ['Environment']);
    assert.deepEqual(r.entities.days, [2]);
  });

  it('maps professions to skills', () => {
    assert.deepEqual(parse("I'm a nurse", { now: NOW }).entities.skills, ['Medical']);
    assert.deepEqual(parse('I work as an accountant', { now: NOW }).entities.skills, ['Accounting']);
  });

  it('reads explicit hours, with am/pm and without', () => {
    assert.deepEqual(parse('after 5pm', { now: NOW }).entities.timeWindow, [17, 24]);
    assert.deepEqual(parse('from 10 to 2', { now: NOW }).entities.timeWindow, [10, 14]);
    assert.deepEqual(parse('between 9am and 1pm', { now: NOW }).entities.timeWindow, [9, 13]);
    assert.deepEqual(parse('before noon', { now: NOW }).entities.timeWindow, [0, 12]);
  });

  it('reads relative dates in Cairo time (Egypt weekend is Friday and Saturday)', () => {
    const tomorrow = parse('anything tomorrow', { now: NOW }).entities.dateRange;
    assert.equal(tomorrow.from, '2026-12-12T22:00:00.000Z');
    assert.equal(tomorrow.to, '2026-12-13T22:00:00.000Z');
    const weekend = parse('this weekend', { now: NOW }).entities.dateRange;
    assert.equal(weekend.from, '2026-12-11T22:00:00.000Z', 'on a Saturday, this weekend is today');
    const nextWeek = parse('next week', { now: NOW }).entities.dateRange;
    assert.equal(nextWeek.from, '2026-12-18T22:00:00.000Z');
  });

  it('understands Egyptian Arabic', () => {
    const r = parse('عايز اتطوع في الجيزة يوم الجمعة الصبح', { now: NOW });
    assert.deepEqual(r.entities.cities, ['Giza']);
    assert.deepEqual(r.entities.days, [5]);
    assert.deepEqual(r.entities.timeWindow, [6, 12]);
    assert.ok(r.intents.find > 0);
    assert.ok(parse('سجلني في التاني', { now: NOW }).intents.join > 0);
    assert.equal(parse('سجلني في التاني', { now: NOW }).entities.ordinal, '2');
  });

  it('treats "good morning" as a greeting and "this weekend" as a date, not a pointer', () => {
    const g = parse('good morning', { now: NOW });
    assert.ok(g.intents.greet > 0);
    assert.equal(g.entities.timeWindow, null);
    assert.equal(parse('anything this weekend?', { now: NOW }).entities.ordinal, null);
    assert.equal(parse('join that one', { now: NOW }).entities.ordinal, 'this');
  });

  it('separates yes, no and transport answers', () => {
    assert.equal(parse('yes please', { now: NOW }).entities.yes, true);
    assert.equal(parse('no thanks', { now: NOW }).entities.no, true);
    assert.equal(parse('yes, public transport', { now: NOW }).entities.transport, 'public');
    assert.equal(parse('I will take the metro', { now: NOW }).entities.transport, 'public');
  });
});

describe('assistant: conversation API', () => {
  let ctx; let call; let ngo; let ngoB; let vol; let other; let admin;
  const ids = {};

  const chat = async (token, message, context, action) => {
    const res = await call('POST', '/api/assistant/message', { token, body: { message, ...(context ? { context } : {}), ...(action ? { action } : {}) } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body;
  };
  /* Runs a whole conversation, carrying the context like the browser does. */
  const talk = async (token, messages) => {
    let context; const replies = [];
    for (const m of messages) {
      const r = await chat(token, m, context);
      context = r.context; replies.push(r);
    }
    return replies;
  };

  before(async () => {
    ctx = await startServer(); call = client(ctx.base);
    ngo = await signup(call, 'ngo');
    ngoB = await signup(call, 'ngo');
    vol = await signup(call);
    other = await signup(call);
    const hash = await bcrypt.hash('Admin-pass-123', 4);
    await ctx.pool.query(`INSERT INTO users (email, password_hash, full_name, role) VALUES ('admin-asst@test.example', $1, 'Test Admin', 'admin')`, [hash]);
    admin = { token: tokenFrom(await call('POST', '/api/auth/login', { body: { email: 'admin-asst@test.example', password: 'Admin-pass-123' } })) };

    const make = async (who, body) => (await call('POST', '/api/opportunities', { token: who.token, body: activityBody(body) })).body.opportunity.id;
    ids.tutoring = await make(ngo, { title: 'Weekly maths tutoring for prep students', cause: 'Education', city: 'Giza', venue: 'Youth centre, Dokki', requiredSkills: ['Teaching'], capacity: 4, startsAt: inDays(4, 8) });
    ids.clinic = await make(ngo, { title: 'Registration desk at a free eye clinic', cause: 'Health', city: 'Alexandria', venue: 'Sidi Gaber clinic hall', requiredSkills: ['Medical'], capacity: 2, startsAt: inDays(6, 15) });
    ids.books = await make(ngo, { title: 'Close the year-end books for a charity', cause: 'Community', city: 'Cairo', mode: 'Online', venue: 'Online video call', requiredSkills: ['Accounting'], capacity: 3, startsAt: inDays(8, 16) });
    ids.tiny = await make(ngoB, { title: 'Single-helper food parcel drop-off', cause: 'Food', city: 'Cairo', venue: 'Food bank, Nasr City', capacity: 1, startsAt: inDays(9, 7) });
  });
  after(() => ctx.close());

  it('greets visitors and explains what it can do', async () => {
    const r = await chat(undefined, 'hello');
    assert.match(r.reply.text, /ATHAR assistant/);
    assert.ok(r.reply.quickReplies.length > 0);
    assert.equal(r.user, null);
  });

  it('searches for a visitor with filters and explains each match', async () => {
    const r = await chat(undefined, 'teaching in Giza');
    assert.equal(r.intent, 'find');
    assert.equal(r.reply.cards[0].id, ids.tutoring);
    assert.ok(r.reply.cards[0].score > 0);
    assert.ok(r.reply.cards[0].reasons.some((x) => /Teaching/.test(x)));
    assert.ok(!r.reply.cards[0].reasons.some((x) => /profile|free hours/.test(x)), 'visitor reasons do not talk about a profile');
    assert.deepEqual(r.context.prefs.cities, ['Giza']);
  });

  it('refines the last search and loosens wishes it cannot meet, saying which', async () => {
    const [first, second] = await talk(undefined, ['medical in alexandria', 'what about online']);
    assert.equal(first.reply.cards[0].id, ids.clinic);
    assert.ok(second.reply.cards.every((c) => c.mode === 'Online'));
    assert.match(second.reply.text, /ignored the skill/);
  });

  it('asks a visitor to log in instead of joining, and creates nothing', async () => {
    const [, r] = await talk(undefined, ['teaching in Giza', 'join the first one']);
    assert.match(r.reply.text, /log in/i);
    assert.ok(r.reply.links.some((l) => l.to === '/login'));
    const { rows } = await ctx.pool.query('SELECT count(*)::int AS n FROM registrations');
    assert.equal(rows[0].n, 0);
  });

  it('signs a volunteer up only after confirmation, recording the transport and an assistant note', async () => {
    const [, ask, done] = await talk(vol.token, ['teaching in Giza', 'join the first one', 'yes, public transport']);
    assert.equal(ask.context.pending.type, 'join');
    assert.match(ask.reply.text, /Sign you up for "Weekly maths tutoring/);
    let n = await ctx.pool.query('SELECT count(*)::int AS n FROM registrations WHERE user_id = $1', [vol.user.id]);
    assert.equal(n.rows[0].n, 1, 'the registration exists only after "yes"');
    assert.equal(done.changed, true);
    assert.match(done.reply.text, /You are confirmed for "Weekly maths tutoring/);
    assert.match(done.reply.text, /ATH-[A-Z0-9]{6}/);
    n = await ctx.pool.query('SELECT status, transport, notes FROM registrations WHERE user_id = $1 AND opportunity_id = $2', [vol.user.id, ids.tutoring]);
    assert.deepEqual(n.rows[0], { status: 'confirmed', transport: 'public', notes: 'Signed up with the ATHAR assistant' });
  });

  it('does not offer activities the volunteer already joined, and reports a duplicate join clearly', async () => {
    const r = await chat(vol.token, 'teaching in Giza');
    assert.ok(!r.reply.cards.some((c) => c.id === ids.tutoring));
    const again = await chat(vol.token, 'sign me up', undefined, { type: 'join', id: ids.tutoring });
    const yes = await chat(vol.token, 'yes', again.context);
    assert.match(yes.reply.text, /already signed up/);
    assert.equal(yes.changed, false);
  });

  it('a "no" keeps everything as it was', async () => {
    const ask = await chat(vol.token, 'join', undefined, { type: 'join', id: ids.books });
    const no = await chat(vol.token, 'no', ask.context);
    assert.equal(no.intent, 'decline_join');
    assert.equal(no.context.pending, null);
    const { rows } = await ctx.pool.query('SELECT 1 FROM registrations WHERE user_id = $1 AND opportunity_id = $2', [vol.user.id, ids.books]);
    assert.equal(rows.length, 0);
  });

  it('puts a volunteer on the waitlist when full and explains why', async () => {
    await call('POST', `/api/opportunities/${ids.tiny}/registrations`, { token: other.token, body: {} });
    const ask = await chat(vol.token, 'join', undefined, { type: 'join', id: ids.tiny });
    assert.match(ask.reply.text, /waitlist/);
    const done = await chat(vol.token, 'yes, own transport', ask.context);
    assert.match(done.reply.text, /You are on the waitlist/);
    assert.match(done.reply.text, /does not use Smart Fill/);
    const why = await chat(vol.token, 'why am I waitlisted?');
    assert.equal(why.intent, 'why_status');
    assert.match(why.reply.text, /Single-helper food parcel/);
    assert.match(why.reply.text, /number 1 on the waitlist/);
  });

  it('lists sign-ups and cancels one after confirmation, promoting the waitlist', async () => {
    const list = await chat(vol.token, 'what am I signed up for?');
    assert.equal(list.intent, 'my_signups');
    assert.equal(list.reply.cards.length, 2);
    const tinyRegOther = (await ctx.pool.query('SELECT id FROM registrations WHERE user_id = $1 AND opportunity_id = $2', [other.user.id, ids.tiny])).rows[0].id;

    /* the other volunteer cancels through the assistant: the waitlisted volunteer is promoted */
    const ask = await chat(other.token, 'cancel my food parcel sign-up');
    assert.equal(ask.context.pending.type, 'cancel');
    assert.equal(ask.context.pending.registrationId, tinyRegOther);
    const done = await chat(other.token, 'yes', ask.context);
    assert.equal(done.changed, true);
    assert.match(done.reply.text, /next volunteer on the waitlist has been confirmed/);
    const { rows } = await ctx.pool.query('SELECT status FROM registrations WHERE user_id = $1 AND opportunity_id = $2', [vol.user.id, ids.tiny]);
    assert.equal(rows[0].status, 'confirmed');
    const why = await chat(vol.token, 'why was I confirmed for the food parcel one?');
    assert.match(why.reply.text, /moved up from the waitlist/);
  });

  it('saves preferences to the profile only after confirmation', async () => {
    const ask = await chat(vol.token, "remember I live in Alexandria, I'm a nurse and I'm free on Fridays in the evening");
    assert.equal(ask.context.pending.type, 'save_prefs');
    assert.match(ask.reply.text, /city: Alexandria/);
    let u = await ctx.pool.query('SELECT city FROM users WHERE id = $1', [vol.user.id]);
    assert.equal(u.rows[0].city, null);
    const done = await chat(vol.token, 'yes', ask.context);
    assert.equal(done.changed, true);
    u = await ctx.pool.query('SELECT city, skills FROM users WHERE id = $1', [vol.user.id]);
    assert.equal(u.rows[0].city, 'Alexandria');
    assert.deepEqual(u.rows[0].skills, ['Medical']);
    const slots = await ctx.pool.query('SELECT weekday, start_hour, end_hour FROM availability_slots WHERE user_id = $1', [vol.user.id]);
    assert.deepEqual(slots.rows, [{ weekday: 5, start_hour: 17, end_hour: 23 }]);
    const profile = await call('GET', '/api/profile', { token: vol.token });
    assert.equal(profile.body.profile.city, 'Alexandria');
  });

  it('gives organisations a forecast of their own activities only', async () => {
    const r = await chat(ngo.token, 'how are my activities doing?');
    assert.equal(r.intent, 'ngo_status');
    const cardIds = r.reply.cards.map((c) => c.id);
    assert.ok(cardIds.includes(ids.tutoring));
    assert.ok(!cardIds.includes(ids.tiny), 'another organisation\'s activity is not shown');
    assert.ok(r.reply.cards.every((c) => typeof c.probability === 'number' && c.advice));
    const needs = await chat(ngo.token, 'which activities need more volunteers?');
    assert.equal(needs.intent, 'ngo_needs');
    assert.ok(needs.reply.cards.every((c) => c.probability < 0.9));
  });

  it('does not let organisations or admins join, and keeps role-only answers to their roles', async () => {
    const r = await chat(ngo.token, 'join', undefined, { type: 'join', id: ids.books });
    assert.match(r.reply.text, /Only volunteer accounts/);
    assert.equal(r.context.pending, null);
    const forecastAsVolunteer = await chat(vol.token, 'which activities need more volunteers?');
    assert.match(forecastAsVolunteer.reply.text, /organisation accounts/);
    const pending = await chat(admin.token, 'which organisations are waiting for verification?');
    assert.match(pending.reply.text, /waiting/);
    const pendingAsVolunteer = await chat(vol.token, 'which organisations are waiting for verification?');
    assert.doesNotMatch(pendingAsVolunteer.reply.text, /Test Org/);
  });

  it('ignores forged context: a pending cancel of someone else\'s registration is refused', async () => {
    const victimReg = (await ctx.pool.query('SELECT id FROM registrations WHERE user_id = $1 AND opportunity_id = $2', [vol.user.id, ids.tutoring])).rows[0].id;
    const forged = { pending: { type: 'cancel', registrationId: victimReg, title: 'x' } };
    const r = await chat(other.token, 'yes', forged);
    assert.match(r.reply.text, /could not cancel it: You can only cancel your own registrations/);
    const { rows } = await ctx.pool.query('SELECT status FROM registrations WHERE id = $1', [victimReg]);
    assert.equal(rows[0].status, 'confirmed');
    /* a visitor replaying a pending join cannot book anything */
    const anon = await chat(undefined, 'yes', { pending: { type: 'join', opportunityId: ids.books, title: 'x' } });
    assert.match(anon.reply.text, /log in/i);
  });

  it('validates the request body and the context strictly', async () => {
    const bad = async (body) => (await call('POST', '/api/assistant/message', { body })).status;
    assert.equal(await bad({}), 400);
    assert.equal(await bad({ message: '   ' }), 400);
    assert.equal(await bad({ message: 'x'.repeat(501) }), 400);
    assert.equal(await bad({ message: 'hi', extra: true }), 400);
    assert.equal(await bad({ message: 'hi', context: { lastResults: [{ id: 'not-a-uuid', title: 'x' }] } }), 400);
    assert.equal(await bad({ message: 'hi', context: { prefs: { cities: ['Paris'] } } }), 400);
    assert.equal(await bad({ message: 'hi', context: { pending: { type: 'delete_everything' } } }), 400);
    assert.equal(await bad({ message: 'hi', action: { type: 'join', id: "1'; DROP TABLE users;--" } }), 400);
  });

  it('rejects a cookie-authenticated message from a foreign origin', async () => {
    const res = await call('POST', '/api/assistant/message', { body: { message: 'hi' }, headers: { Origin: 'https://evil.example' } });
    assert.equal(res.status, 403);
  });

  it('answers unknown messages with examples, without failing', async () => {
    const r = await chat(undefined, 'qwzx plorb');
    assert.equal(r.understood, false);
    assert.match(r.reply.text, /did not catch that/);
  });

  it('clears the conversation preferences on "start over"', async () => {
    const [, r] = await talk(undefined, ['online health activities', 'start over']);
    assert.deepEqual(r.context.prefs.causes, []);
    assert.equal(r.context.prefs.mode, null);
  });
});
