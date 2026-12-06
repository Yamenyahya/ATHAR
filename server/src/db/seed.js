/*
 * Demo data for development and the live demo. All accounts, organisations and activities are invented.
 * All demo accounts share one password (below): never use this seed in production.
 */
import bcrypt from 'bcrypt';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';

export const DEMO_PASSWORD = 'Demo-Pass-123';
const code = () => `ATH-${randomBytes(4).toString('hex').toUpperCase()}`;
/* A moment N days from today at an hour of Cairo local time (UTC+2 in winter). */
const at = (days, hourCairo) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days, hourCairo - 2, 0, 0));
};

export async function seed(db) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, config.bcryptCost);
  const user = async (email, fullName, role, extra = {}) => {
    const { rows } = await db.query(
      `INSERT INTO users (email, password_hash, full_name, role, city, skills, interests) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [email, hash, fullName, role, extra.city ?? null, extra.skills ?? [], extra.interests ?? []],
    );
    return rows[0].id;
  };
  const org = async (ownerId, name, email, city, verified) => {
    const { rows } = await db.query(
      `INSERT INTO organizations (owner_id, name, contact_email, city, verified, verified_at) VALUES ($1,$2,$3,$4,$5,CASE WHEN $5 THEN now() END) RETURNING id`,
      [ownerId, name, email, city, verified],
    );
    return rows[0].id;
  };
  const opp = async (orgId, o) => {
    const { rows } = await db.query(
      `INSERT INTO opportunities (organization_id, title, description, cause, city, mode, venue, starts_at, duration_hours, capacity, required_skills, urgent, smart_fill, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [orgId, o.title, o.description, o.cause, o.city, o.mode ?? 'On-site', o.venue, o.startsAt, o.hours, o.capacity, o.skills ?? [], o.urgent ?? false, o.smart ?? false, o.status ?? 'open'],
    );
    return rows[0].id;
  };
  /* Every seeded registration also gets its audit event, so "Why this status?" is never empty. */
  const reg = async (oppId, userId, status) => {
    const { rows } = await db.query(`INSERT INTO registrations (opportunity_id, user_id, status, code, transport) VALUES ($1,$2,$3,$4,'own') RETURNING id`, [oppId, userId, status, code()]);
    const first = status === 'waitlisted' ? 'waitlisted' : 'confirmed';
    await db.query('INSERT INTO registration_events (registration_id, event, detail) VALUES ($1, $2, $3)', [rows[0].id, first, JSON.stringify({ decision: { reason: first === 'confirmed' ? 'spot_available' : 'full' } })]);
    if (status === 'attended' || status === 'no_show') await db.query('INSERT INTO registration_events (registration_id, event, detail) VALUES ($1, $2, $3)', [rows[0].id, status, JSON.stringify({ by: 'organisation' })]);
  };

  await user('admin@athar.test', 'ATHAR Admin', 'admin');

  const ngo1 = await user('ngo1@athar.test', 'Nile Table Coordinator', 'ngo', { city: 'Cairo' });
  const ngo2 = await user('ngo2@athar.test', 'Bright Steps Coordinator', 'ngo', { city: 'Giza' });
  const ngo3 = await user('ngo3@athar.test', 'Warm Hands Coordinator', 'ngo', { city: 'Mansoura' });
  const org1 = await org(ngo1, 'Nile Table Foundation', 'ngo1@athar.test', 'Cairo', true);
  const org2 = await org(ngo2, 'Bright Steps Learning', 'ngo2@athar.test', 'Giza', true);
  const org3 = await org(ngo3, 'Warm Hands Mansoura', 'ngo3@athar.test', 'Mansoura', false);

  /* 14 volunteers: 4 reliable, 4 average, 4 flaky, 2 brand new (no history). */
  const profiles = [
    ['Mariam Hassan', 'Cairo', ['Teaching'], ['Education']],
    ['Omar Khaled', 'Cairo', [], ['Food', 'Community']],
    ['Salma Adel', 'Giza', ['Medical'], ['Health']],
    ['Youssef Nabil', 'Cairo', ['Graphic design'], ['Community']],
    ['Nour Samir', 'Alexandria', ['Teaching'], ['Education']],
    ['Karim Fathy', 'Cairo', [], ['Environment']],
    ['Hana Mostafa', 'Giza', ['Accounting'], ['Community']],
    ['Ali Mahmoud', 'Mansoura', [], ['Environment', 'Food']],
    ['Laila Ibrahim', 'Cairo', ['Photography'], ['Health']],
    ['Tarek Wael', 'Cairo', [], ['Food']],
    ['Dalia Ashraf', 'Alexandria', ['Medical'], ['Health']],
    ['Fady Samy', 'Giza', [], ['Education']],
    ['Rana Tamer', 'Cairo', ['Teaching'], ['Education', 'Food']],
    ['Sherif Gamal', 'Cairo', [], ['Food']],
  ];
  const vols = [];
  for (let i = 0; i < profiles.length; i += 1) {
    const [name, city, skills, interests] = profiles[i];
    const id = await user(`vol${String(i + 1).padStart(2, '0')}@athar.test`, name, 'volunteer', { city, skills, interests });
    vols.push(id);
    /* Free on Friday and Saturday mornings (Cairo time), some also on weekday evenings. */
    await db.query('INSERT INTO availability_slots (user_id, weekday, start_hour, end_hour) VALUES ($1,5,8,16),($1,6,8,16)', [id]);
    if (i % 3 === 0) await db.query('INSERT INTO availability_slots (user_id, weekday, start_hour, end_hour) VALUES ($1,2,17,21)', [id]);
  }

  /* History: three completed activities create each volunteer's attendance record. */
  const past = [];
  for (const [i, o] of [
    { title: 'Packing day for a neighbourhood food drive', cause: 'Food', city: 'Cairo', venue: 'Community hall, Nasr City', org: org1 },
    { title: 'Weekend reading circle for primary students', cause: 'Education', city: 'Giza', venue: 'Learning centre, Dokki', org: org2 },
    { title: 'Riverbank clean-up and recycling sort', cause: 'Environment', city: 'Cairo', venue: 'Riverside walkway, Maadi', org: org1 },
  ].entries()) {
    past.push(await opp(o.org, { ...o, description: 'A completed activity kept so the demo has attendance history to learn from.', startsAt: at(-(10 + i * 7), 10), hours: 3, capacity: 20, status: 'completed' }));
  }
  /* reliability tiers: index 0-3 always attend, 4-7 attend 2 of 3, 8-11 attend 1 of 3, 12-13 no history */
  for (let v = 0; v < 12; v += 1) {
    for (let p = 0; p < 3; p += 1) {
      const attends = v < 4 ? true : v < 8 ? p !== 2 : p === 0;
      await reg(past[p], vols[v], attends ? 'attended' : 'no_show');
    }
  }

  const future = [
    { title: 'Pack 3,000 meal boxes for weekend distribution', cause: 'Food', city: 'Cairo', venue: 'Community hall, Nasr City', org: org1, days: 3, hour: 10, hours: 4, capacity: 10, urgent: true, smart: true, description: 'Boxes must leave the hall by the afternoon. A team lead briefs everyone at the start. Smart Fill is on, so a few extra sign-ups are accepted to cover expected no-shows.' },
    { title: 'Weekly maths tutoring for prep-school students', cause: 'Education', city: 'Giza', venue: 'Learning centre, Dokki', org: org2, days: 5, hour: 11, hours: 3, capacity: 6, skills: ['Teaching'], description: 'Small groups of five students work through the weekly worksheet with a volunteer tutor.' },
    { title: 'Registration desk at a free medical camp', cause: 'Health', city: 'Alexandria', venue: 'Public school, Sidi Gaber', org: org1, days: 2, hour: 9, hours: 6, capacity: 4, skills: ['Medical'], urgent: true, description: 'Register patients, issue queue numbers and guide families to the right clinic room.' },
    { title: 'Nile riverbank clean-up and sorting', cause: 'Environment', city: 'Cairo', venue: 'Riverside walkway, Maadi', org: org1, days: 8, hour: 9, hours: 3, capacity: 30, description: 'A morning clean-up open to groups and individuals. Gloves and bags are provided.' },
    { title: 'Design a poster set for a winter-clothes drive', cause: 'Community', city: 'Mansoura', venue: 'Online, with one briefing call', org: org3, days: 6, hour: 14, hours: 2, capacity: 3, mode: 'Online', skills: ['Graphic design'], description: 'A small remote task for designers who can work with Arabic typography.' },
    { title: 'Weekly reading circle for primary students', cause: 'Education', city: 'Alexandria', venue: 'Library annex, Smouha', org: org2, days: 9, hour: 12, hours: 2, capacity: 8, description: 'Friendly and low-pressure. Read aloud to a group of six children.' },
    { title: 'Help a small charity close its year-end books', cause: 'Community', city: 'Cairo', venue: 'Online, shared spreadsheet', org: org1, days: 12, hour: 18, hours: 3, capacity: 3, mode: 'Online', skills: ['Accounting'], description: 'Reconcile donation receipts with the bank statement and prepare a one-page summary.' },
    { title: 'Community tree-planting morning', cause: 'Environment', city: 'Mansoura', venue: 'Public garden, University district', org: org3, days: 10, hour: 9, hours: 4, capacity: 25, description: 'Dig and plant saplings in teams of five. Tools are provided on site.' },
    { title: 'Support team for an eye-screening camp', cause: 'Health', city: 'Cairo', venue: 'Clinic hall, Shubra', org: org1, days: 11, hour: 10, hours: 5, capacity: 12, skills: ['Medical', 'Photography'], description: 'Guide patients through screening stations and keep waiting areas orderly.' },
  ];
  const ids = [];
  for (const f of future) ids.push(await opp(f.org, { ...f, startsAt: at(f.days, f.hour), hours: f.hours }));

  /* Pre-fill the Smart Fill demo: 10 of 10 places confirmed with a mix of reliable and flaky volunteers. */
  for (const v of [0, 1, 2, 3, 4, 5, 8, 9, 10, 11]) await reg(ids[0], vols[v], 'confirmed');
  /* Yesterday's activity, still open: the NGO can record who came, then mark it completed. */
  const yesterday = await opp(org1, {
    title: 'Sort winter-clothes donations at the warehouse', cause: 'Community', city: 'Cairo', venue: 'Donation warehouse, Ain Shams',
    description: 'Sort donated coats and blankets by size and pack them for three partner villages. Happened yesterday: record attendance.',
    startsAt: at(-1, 10), hours: 3, capacity: 6,
  });
  for (const v of [6, 7, 13]) await reg(yesterday, vols[v], 'confirmed');
  /* Almost-full medical camp and tutoring activities, so "urgent" and waitlists are visible. */
  for (const v of [2, 10]) await reg(ids[2], vols[v], 'confirmed');
  await reg(ids[1], vols[0], 'confirmed');
  return { ngoOrgIds: [org1, org2, org3], opportunityIds: ids, volunteerIds: vols };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  seed(pool)
    .then(() => console.log(`Seeded. Demo password for every account: ${DEMO_PASSWORD}\n  admin@athar.test | ngo1@athar.test | vol01@athar.test ... vol14@athar.test`))
    .catch((e) => { console.error('Seed failed:', e.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
