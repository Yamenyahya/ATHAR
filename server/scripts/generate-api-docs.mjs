/*
 * Generates docs/API.md (with REAL example responses) and docs/ATHAR.postman_collection.json.
 * Needs the API running on :3001 with the demo seed loaded:  npm run db:reset && npm start   then:  node scripts/generate-api-docs.mjs
 */
import { writeFileSync } from 'node:fs';

const BASE = process.env.API_URL || 'http://localhost:3001';
const DOCS = new URL('../../docs/', import.meta.url);
const PASSWORD = 'Demo-Pass-123';

const jar = {};
async function call(who, method, path, body) {
  const res = await fetch(`${BASE}${path}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(jar[who] ? { Cookie: jar[who] } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get('set-cookie');
  if (set && /athar_token=[^;]+/.test(set)) jar[who] = /athar_token=[^;]+/.exec(set)[0];
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}

/* Keep examples short: first array item only, long strings cut. */
const shrink = (v, depth = 0) => {
  if (Array.isArray(v)) return v.length > 1 && depth < 2 ? [shrink(v[0], depth + 1), '...'] : v.map((x) => shrink(x, depth + 1));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shrink(x, depth + 1)]));
  if (typeof v === 'string' && v.length > 90) return `${v.slice(0, 87)}...`;
  return v;
};
const fmt = (r) => `\`${r.status}\`\n\n\`\`\`json\n${r.json === null ? '(no body)' : JSON.stringify(shrink(r.json), null, 2)}\n\`\`\``;

await call('admin', 'POST', '/api/auth/login', { email: 'admin@athar.test', password: PASSWORD });
await call('ngo', 'POST', '/api/auth/login', { email: 'ngo1@athar.test', password: PASSWORD });
await call('ngo2', 'POST', '/api/auth/login', { email: 'ngo2@athar.test', password: PASSWORD });
const volLogin = await call('vol', 'POST', '/api/auth/login', { email: 'vol13@athar.test', password: PASSWORD });

const list = await call('anon', 'GET', '/api/opportunities?city=Cairo&limit=2');
const mealId = (await call('anon', 'GET', '/api/opportunities?q=meal&limit=1')).json.data[0].id;
const tutoringId = (await call('anon', 'GET', '/api/opportunities?q=maths&limit=1')).json.data[0].id;
const startsAt = new Date(Date.now() + 6 * 864e5).toISOString();
const newActivity = { title: 'Weekend school repainting day', description: 'Paint classrooms and hallways with a team lead. Paint and brushes are provided.', cause: 'Community', city: 'Cairo', venue: 'Public school, Heliopolis', startsAt, durationHours: 4, capacity: 15, requiredSkills: [], urgent: false, smartFill: true };

const E = {};
E.register = await call('anon', 'POST', '/api/auth/register', { email: `demo.${Date.now()}@example.test`, password: 'Demo-Pass-123', fullName: 'Demo Volunteer', role: 'volunteer', city: 'Cairo' });
E.registerBad = await call('anon', 'POST', '/api/auth/register', { email: 'not-an-email', password: 'short', fullName: 'Ab', role: 'volunteer' });
E.login = volLogin;
E.loginBad = await call('anon', 'POST', '/api/auth/login', { email: 'vol13@athar.test', password: 'Wrong-pass1' });
E.me = await call('vol', 'GET', '/api/auth/me');
E.meAnon = await call('anon', 'GET', '/api/auth/me');
E.profile = await call('vol', 'GET', '/api/profile');
E.profileUpdate = await call('vol', 'PATCH', '/api/profile', { city: 'Cairo', skills: ['Teaching'], interests: ['Education', 'Food'], availability: [{ weekday: 5, startHour: 8, endHour: 16 }] });
E.orgMe = await call('ngo', 'GET', '/api/organizations/me');
E.verify = await call('admin', 'PATCH', `/api/organizations/${E.orgMe.json.organization.id}/verify`, { verified: true });
E.list = list;
E.mine = await call('ngo', 'GET', '/api/opportunities/mine');
E.create = await call('ngo', 'POST', '/api/opportunities', newActivity);
E.createBad = await call('ngo', 'POST', '/api/opportunities', { ...newActivity, capacity: 0, cause: 'Sports', startsAt: '2020-01-01T10:00:00Z' });
E.createForbidden = await call('vol', 'POST', '/api/opportunities', newActivity);
const newId = E.create.json.opportunity.id;
E.get = await call('anon', 'GET', `/api/opportunities/${newId}`);
E.update = await call('ngo', 'PATCH', `/api/opportunities/${newId}`, { capacity: 20, urgent: true });
E.updateForeign = await call('ngo', 'PATCH', `/api/opportunities/${tutoringId}`, { title: 'Trying to edit someone else activity' });
E.join = await call('vol', 'POST', `/api/opportunities/${mealId}/registrations`, { transport: 'public', notes: 'Happy to carry boxes' });
E.joinAgain = await call('vol', 'POST', `/api/opportunities/${mealId}/registrations`, {});
E.myRegs = await call('vol', 'GET', '/api/registrations/me');
const regId = E.join.json.registration.id;
E.regPatch = await call('vol', 'PATCH', `/api/registrations/${regId}`, { notes: 'I can also bring a trolley' });
E.events = await call('vol', 'GET', `/api/registrations/${regId}/events`);
E.roster = await call('ngo', 'GET', `/api/opportunities/${mealId}/registrations`);
E.fillPlan = await call('ngo', 'GET', `/api/opportunities/${mealId}/fill-plan`);
E.recs = await call('vol', 'GET', '/api/recommendations?limit=2');
E.asstSearch = await call('visitor', 'POST', '/api/assistant/message', { message: 'teaching in Giza' });
E.asstJoinAsk = await call('vol', 'POST', '/api/assistant/message', { message: 'join the first one', context: E.asstSearch.json.context });
E.asstBad = await call('visitor', 'POST', '/api/assistant/message', { message: '', context: { prefs: { cities: ['Paris'] } } });
E.cancel = await call('vol', 'DELETE', `/api/registrations/${regId}`);
E.delete = await call('ngo', 'DELETE', `/api/opportunities/${newId}`);
E.getGone = await call('anon', 'GET', `/api/opportunities/${newId}`);
E.logout = await call('vol', 'POST', '/api/auth/logout');
E.afterLogout = await call('vol', 'GET', '/api/registrations/me');
E.health = await call('anon', 'GET', '/api/health');

const rows = [
  ['Auth', 'POST', '/api/auth/register', 'Create a volunteer or NGO account (NGO also creates its organisation). Sets the session cookie.', 'None', '`{ email, password, fullName, role: "volunteer"|"ngo", organizationName? (required for ngo), city? }`', ['register', 'registerBad']],
  ['Auth', 'POST', '/api/auth/login', 'Log in. Sets an httpOnly JWT cookie.', 'None', '`{ email, password }`', ['login', 'loginBad']],
  ['Auth', 'POST', '/api/auth/logout', 'Log out and revoke every token of this user (token_version + 1).', 'Any user', 'none', ['logout', 'afterLogout']],
  ['Auth', 'GET', '/api/auth/me', 'The signed-in user (401 when not signed in).', 'Any user', 'none', ['me', 'meAnon']],
  ['Auth', 'GET', '/api/auth/session', 'Like /me but answers `{ "user": null }` with 200 when nobody is signed in (used by the React app on start-up).', 'Optional', 'none', []],
  ['Profile', 'GET', '/api/profile', 'Volunteer profile, free hours and estimated reliability.', 'Volunteer', 'none', ['profile']],
  ['Profile', 'PATCH', '/api/profile', 'Update profile fields and replace free-hour slots (weekday 0 = Sunday, Cairo time).', 'Volunteer', '`{ fullName?, phone?, city?, skills?, interests?, availability?: [{ weekday, startHour, endHour }] }`', ['profileUpdate']],
  ['Organisation', 'GET', '/api/organizations/me', 'The NGO user\'s organisation.', 'NGO', 'none', ['orgMe']],
  ['Organisation', 'PATCH', '/api/organizations/me', 'Edit organisation name, contact email or city.', 'NGO', '`{ name?, contactEmail?, city? }`', []],
  ['Organisation', 'PATCH', '/api/organizations/:id/verify', 'Mark an organisation verified or not (manual document check).', 'Admin', '`{ verified: boolean }`', ['verify']],
  ['Activities (CRUD)', 'GET', '/api/opportunities', '**READ (list).** Open future activities. Query: `q, city, cause, urgent, skillBased, includePast, limit (1-100), offset`.', 'Public', 'none', ['list']],
  ['Activities (CRUD)', 'GET', '/api/opportunities/:id', '**READ (one).**', 'Public', 'none', ['get', 'getGone']],
  ['Activities (CRUD)', 'POST', '/api/opportunities', '**CREATE.** Post an activity for the NGO\'s organisation.', 'NGO', '`{ title, description, cause, city, mode?, venue, startsAt (future ISO), durationHours 1-12, capacity 1-500, requiredSkills?, urgent?, smartFill? }`', ['create', 'createBad', 'createForbidden']],
  ['Activities (CRUD)', 'PATCH', '/api/opportunities/:id', '**UPDATE.** Edit own activity. Rules: capacity cannot drop below confirmed volunteers; time is locked once volunteers are confirmed; `status: "cancelled"` cancels every registration; raising capacity promotes the waitlist.', 'NGO (owner)', 'any subset of the create fields plus `status`', ['update', 'updateForeign']],
  ['Activities (CRUD)', 'DELETE', '/api/opportunities/:id', '**DELETE.** Only when nobody has registered (otherwise 409 `HAS_REGISTRATIONS`: cancel instead).', 'NGO (owner)', 'none', ['delete']],
  ['Activities', 'GET', '/api/opportunities/mine', 'All activities of the NGO\'s organisation, any status.', 'NGO', 'none', ['mine']],
  ['Registrations', 'POST', '/api/opportunities/:id/registrations', 'Join. Runs in one transaction with row locks: no overbooking, no double-booking. Result is `confirmed` or `waitlisted`, with the reason (Smart Fill policy).', 'Volunteer', '`{ transport?: "own"|"ride-share"|"public", notes? (max 200) }`', ['join', 'joinAgain']],
  ['Registrations', 'GET', '/api/registrations/me', 'My registrations with activity details and waitlist position.', 'Volunteer', 'none', ['myRegs']],
  ['Registrations', 'PATCH', '/api/registrations/:id', 'Volunteer: edit own `notes`/`transport`. NGO owner: record attendance `status: "attended"|"no_show"` (only after the activity started).', 'Volunteer (own) / NGO (owner)', '`{ transport?, notes?, status? }`', ['regPatch']],
  ['Registrations', 'DELETE', '/api/registrations/:id', 'Cancel my registration; the next waitlisted volunteer is promoted automatically.', 'Volunteer (own)', 'none', ['cancel']],
  ['Registrations', 'GET', '/api/registrations/:id/events', 'Audit trail of automatic decisions for one registration.', 'Volunteer (own) / NGO (owner)', 'none', ['events']],
  ['Registrations', 'GET', '/api/opportunities/:id/registrations', 'Roster with each volunteer\'s estimated reliability.', 'NGO (owner)', 'none', ['roster']],
  ['Advanced feature', 'GET', '/api/recommendations', 'Match-score ranking of open activities for this volunteer, with reasons. Query: `limit` (1-20).', 'Volunteer', 'none', ['recs']],
  ['Assistant', 'POST', '/api/assistant/message', 'The "Ask Athar" assistant. Understands short English or Egyptian-Arabic messages, searches with the match score, and (after the user says yes) joins, cancels or saves preferences for the signed-in volunteer; forecasts for NGOs. Stateless: the browser sends back `context`. Rate limit 40/min.', 'Public (actions need a volunteer or NGO session)', '`{ message (1-500), context?, action?: { type: "join"|"details"|"cancel", id } }`', ['asstSearch', 'asstJoinAsk', 'asstBad']],
  ['Advanced feature', 'GET', '/api/opportunities/:id/fill-plan', 'Smart Fill forecast: probability of enough volunteers, expected shortfall/surplus, attendance distribution and advice.', 'NGO (owner)', 'none', ['fillPlan']],
  ['System', 'GET', '/api/health', 'Liveness and database check.', 'Public', 'none', ['health']],
];

let md = `# ATHAR API specification (Milestone 2)

Base URL (development): \`http://localhost:3001\`. All bodies are JSON. Every response has an \`X-Request-Id\` header.
Generated from a live run by \`server/scripts/generate-api-docs.mjs\`, so the examples are real responses (long values shortened).

## Authentication, expiry and logout

* Login and registration set a **JWT in an httpOnly cookie** named \`athar_token\` (HS256, signed with \`JWT_SECRET\`). JavaScript cannot read it.
* The token is also accepted as \`Authorization: Bearer <token>\` for API tools.
* **Expiry:** tokens last \`JWT_EXPIRES_IN_SECONDS\` (default 2 hours). After that the API answers \`401\` and the user must log in again.
* **Logout:** \`POST /api/auth/logout\` clears the cookie **and** increments \`users.token_version\`. Every token carries the version it was issued with, so all older tokens of that user stop working immediately, even if copied elsewhere.
* Passwords are stored only as **bcrypt** hashes. Password rules: 8 to 72 characters with a letter and a number.
* Authorization: three roles (\`volunteer\`, \`ngo\`, \`admin\`). Ownership is enforced in the service layer: an NGO can only change its own activities and rosters; a volunteer can only read or cancel their own registrations.
* CORS allows only \`FRONTEND_ORIGIN\`. Cookie-authenticated writes from any other \`Origin\` are rejected with 403.

## Error format

\`\`\`json
{ "error": { "code": "VALIDATION_ERROR", "message": "Some values are missing or invalid.", "details": [ { "field": "capacity", "message": "..." } ], "requestId": "..." } }
\`\`\`

| Status | Meaning |
| --- | --- |
| 400 | Validation failed (\`details\` lists each field), malformed JSON or id |
| 401 | Not signed in, token expired or revoked, wrong credentials |
| 403 | Signed in but not allowed (wrong role, not the owner, wrong origin) |
| 404 | Not found |
| 409 | Business rule conflict (\`TIME_CONFLICT\`, \`ALREADY_REGISTERED\`, \`ACTIVITY_CLOSED\`, \`HAS_REGISTRATIONS\`, \`CAPACITY_BELOW_CONFIRMED\`, \`TIME_LOCKED\`, \`EMAIL_TAKEN\`...) |
| 429 | Too many login or registration attempts, or assistant messages (40 a minute) |
| 500 | Unexpected error. The body is generic; details (including stack) are only in the server log |

## The four required business endpoints (full CRUD on activities)

| C | R | U | D |
| --- | --- | --- | --- |
| POST /api/opportunities | GET /api/opportunities and GET /api/opportunities/:id | PATCH /api/opportunities/:id | DELETE /api/opportunities/:id |

Registrations (join, list, edit, cancel), the profile, the organisation and the two advanced-feature endpoints are additional business endpoints. Authentication endpoints are separate.

## Endpoint table

| Group | Method | Route | Purpose | Auth | Request body |
| --- | --- | --- | --- | --- | --- |
${rows.map((r) => `| ${r[0]} | ${r[1]} | \`${r[2]}\` | ${r[3]} | ${r[4]} | ${r[5]} |`).join('\n')}

## Examples (real responses)

${rows.filter((r) => r[6].length).map((r) => `### ${r[1]} ${r[2]}\n\n${r[6].map((k, i) => `**${i === 0 ? 'Success' : 'Error / second case'}** (${k}): ${fmt(E[k])}`).join('\n\n')}`).join('\n\n')}
`;
writeFileSync(new URL('API.md', DOCS), md);

/* ---------------- Postman collection ---------------- */
const tests = (...lines) => ({ listen: 'test', script: { type: 'text/javascript', exec: lines } });
const pre = (...lines) => ({ listen: 'prerequest', script: { type: 'text/javascript', exec: lines } });
const req = (name, method, path, body, events = []) => ({
  name, event: events,
  request: { method, header: body ? [{ key: 'Content-Type', value: 'application/json' }] : [], body: body ? { mode: 'raw', raw: typeof body === 'string' ? body : JSON.stringify(body, null, 2) } : undefined, url: { raw: `{{baseUrl}}${path}`, host: ['{{baseUrl}}'], path: path.split('?')[0].split('/').filter(Boolean), query: path.includes('?') ? path.split('?')[1].split('&').map((p) => ({ key: p.split('=')[0], value: p.split('=')[1] })) : undefined } },
});
const status = (code) => tests(`pm.test("status is ${code}", () => pm.response.to.have.status(${code}));`);
const folder = (name, item) => ({ name, item });
const login = (name, email) => req(name, 'POST', '/api/auth/login', { email, password: PASSWORD }, [status(200)]);

const collection = {
  info: { name: 'ATHAR API (Milestone 2)', description: 'Run the folders in order with the Collection Runner (or `newman run`). Needs the demo seed: `npm run db:reset` in server/. Postman keeps the httpOnly session cookie automatically.', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  variable: [{ key: 'baseUrl', value: 'http://localhost:3001' }],
  item: [
    folder('1. Successful volunteer workflow', [
      req('Health check', 'GET', '/api/health', null, [status(200)]),
      login('Log in as volunteer', 'vol13@athar.test'),
      req('Who am I', 'GET', '/api/auth/me', null, [tests('pm.test("status is 200", () => pm.response.to.have.status(200));', 'pm.test("role is volunteer", () => pm.expect(pm.response.json().user.role).to.eql("volunteer"));')]),
      req('Update profile (free hours, skills)', 'PATCH', '/api/profile', { city: 'Cairo', skills: ['Teaching'], interests: ['Education', 'Food'], availability: [{ weekday: 5, startHour: 8, endHour: 16 }] }, [status(200)]),
      req('Recommendations with reasons', 'GET', '/api/recommendations?limit=3', null, [tests('pm.test("status is 200", () => pm.response.to.have.status(200));', 'const body = pm.response.json();', 'pm.test("every result explains itself", () => body.data.every(r => r.reasons.length > 0 && r.score >= 0));')]),
      req('Ask the assistant for matches', 'POST', '/api/assistant/message', { message: 'medical in Alexandria' }, [tests('pm.test("status is 200", () => pm.response.to.have.status(200));', 'const r = pm.response.json();', 'pm.test("returns activity cards with reasons", () => pm.expect(r.reply.cards.length).to.be.above(0) && pm.expect(r.reply.cards[0].reasons.length).to.be.above(0));', 'pm.test("returns the conversation context", () => pm.expect(r.context.prefs.cities).to.eql(["Alexandria"]));')]),
      req('Find the meal-box activity', 'GET', '/api/opportunities?q=meal&limit=1', null, [tests('pm.test("status is 200", () => pm.response.to.have.status(200));', 'pm.collectionVariables.set("mealId", pm.response.json().data[0].id);')]),
      req('Join (Smart Fill decides)', 'POST', '/api/opportunities/{{mealId}}/registrations', { transport: 'public', notes: 'Happy to carry boxes' }, [tests('pm.test("status is 201", () => pm.response.to.have.status(201));', 'const r = pm.response.json();', 'pm.test("confirmed or waitlisted with a reason", () => pm.expect(["confirmed","waitlisted"]).to.include(r.registration.status) && pm.expect(r.decision.reason).to.be.a("string"));', 'pm.collectionVariables.set("registrationId", r.registration.id);')]),
      req('My registrations', 'GET', '/api/registrations/me', null, [status(200)]),
      req('Edit my note', 'PATCH', '/api/registrations/{{registrationId}}', { notes: 'I can also bring a trolley' }, [status(200)]),
      req('Audit trail', 'GET', '/api/registrations/{{registrationId}}/events', null, [tests('pm.test("status is 200", () => pm.response.to.have.status(200));', 'pm.test("has at least one event", () => pm.expect(pm.response.json().data.length).to.be.above(0));')]),
      req('Cancel my registration', 'DELETE', '/api/registrations/{{registrationId}}', null, [status(200)]),
      req('Log out', 'POST', '/api/auth/logout', null, [status(204)]),
    ]),
    folder('2. Rejected invalid requests', [
      req('Register with bad email, weak password, short name', 'POST', '/api/auth/register', { email: 'not-an-email', password: 'short', fullName: 'Ab', role: 'volunteer' }, [tests('pm.test("status is 400", () => pm.response.to.have.status(400));', 'pm.test("field errors are listed", () => pm.expect(pm.response.json().error.details.length).to.be.at.least(3));', 'pm.test("no stack trace or file paths leaked", () => pm.expect(pm.response.text()).to.not.match(/\\.js:\\d+|node_modules/));')]),
      req('Log in with a wrong password', 'POST', '/api/auth/login', { email: 'vol13@athar.test', password: 'Wrong-pass1' }, [status(401)]),
      req('Malformed activity id', 'GET', '/api/opportunities/not-a-uuid', null, [status(400)]),
      req('Assistant rejects a tampered context', 'POST', '/api/assistant/message', { message: 'yes', context: { pending: { type: 'cancel', registrationId: 'not-a-uuid', title: 'x' } } }, [status(400)]),
    ]),
    folder('3. Unauthorized access attempts', [
      req('Anonymous reads registrations (not logged in)', 'GET', '/api/registrations/me', null, [status(401)]),
      login('Log in as volunteer again', 'vol13@athar.test'),
      req('Volunteer tries to post an activity', 'POST', '/api/opportunities', { title: 'Volunteers should not post', description: 'This request must be rejected because volunteers cannot post.', cause: 'Food', city: 'Cairo', venue: 'Nowhere in particular', startsAt: '2031-01-01T10:00:00Z', durationHours: 2, capacity: 5 }, [status(403)]),
      req('Volunteer opens the NGO roster', 'GET', '/api/opportunities/{{mealId}}/registrations', null, [status(403)]),
      req('Log out', 'POST', '/api/auth/logout', null, [status(204)]),
    ]),
    folder('4. NGO CRUD and ownership', [
      login('Log in as NGO 1', 'ngo1@athar.test'),
      req('CREATE activity', 'POST', '/api/opportunities', JSON.stringify({ title: 'Weekend school repainting day', description: 'Paint classrooms and hallways with a team lead. Paint and brushes are provided.', cause: 'Community', city: 'Cairo', venue: 'Public school, Heliopolis', startsAt: '{{startsAt}}', durationHours: 4, capacity: 15, smartFill: true }, null, 2).replace('"{{startsAt}}"', '"{{startsAt}}"'), [pre('pm.variables.set("startsAt", new Date(Date.now() + 6*864e5).toISOString());'), tests('pm.test("status is 201", () => pm.response.to.have.status(201));', 'pm.collectionVariables.set("newId", pm.response.json().opportunity.id);')]),
      req('READ activity', 'GET', '/api/opportunities/{{newId}}', null, [status(200)]),
      req('UPDATE activity', 'PATCH', '/api/opportunities/{{newId}}', { capacity: 20, urgent: true }, [tests('pm.test("status is 200", () => pm.response.to.have.status(200));', 'pm.test("capacity changed", () => pm.expect(pm.response.json().opportunity.capacity).to.eql(20));')]),
      req('Invalid create (capacity 0, bad cause, past date)', 'POST', '/api/opportunities', { title: 'Weekend school repainting day', description: 'Paint classrooms and hallways with a team lead. Paint and brushes are provided.', cause: 'Sports', city: 'Cairo', venue: 'Public school, Heliopolis', startsAt: '2020-01-01T10:00:00Z', durationHours: 4, capacity: 0 }, [status(400)]),
      req('Smart Fill forecast', 'GET', '/api/opportunities/{{mealId}}/fill-plan', null, [tests('pm.test("status is 200", () => pm.response.to.have.status(200));', 'const p = pm.response.json().plan;', 'pm.test("forecast has probability and advice", () => pm.expect(p.probabilityOfEnoughVolunteers).to.be.within(0,1) && pm.expect(p.advice).to.be.a("string"));')]),
      req('Find another NGO\'s activity', 'GET', '/api/opportunities?q=maths&limit=1', null, [tests('pm.collectionVariables.set("foreignId", pm.response.json().data[0].id);')]),
      req('Edit another NGO\'s activity (forbidden)', 'PATCH', '/api/opportunities/{{foreignId}}', { title: 'Trying to edit someone else activity' }, [status(403)]),
      req('DELETE activity', 'DELETE', '/api/opportunities/{{newId}}', null, [status(204)]),
      req('READ deleted activity', 'GET', '/api/opportunities/{{newId}}', null, [status(404)]),
      req('Log out', 'POST', '/api/auth/logout', null, [status(204)]),
    ]),
  ],
};
writeFileSync(new URL('ATHAR.postman_collection.json', DOCS), JSON.stringify(collection, null, 2));
console.log('Wrote docs/API.md and docs/ATHAR.postman_collection.json');
