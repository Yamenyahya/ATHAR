/*
 * The ATHAR assistant ("Ask Athar"): a task agent that runs inside the API, without any external AI service.
 *
 *   message ──> nlu.parse ──> intent + entities ──> agent decides ──> tools (search, join, cancel, save, forecast)
 *                                   ^                                        │
 *                 conversation context (preferences, last list, pending) <───┘
 *
 * The agent never trusts the client with anything that matters: the context sent back by the browser only holds
 * search preferences and ids of items it showed, and every action re-checks the logged-in user, the role and
 * the database through the same services the rest of the API uses (joinActivity, cancelRegistration ...).
 * Anything that changes data (joining, cancelling, saving the profile) is confirmed by the user first.
 */
import { withTransaction } from '../db/pool.js';
import { AppError } from '../utils/errors.js';
import { decideAcceptance, fillPlan } from '../services/attendance.js';
import { cairoParts, rankOpportunities } from '../services/matching.js';
import { OPPORTUNITY_SELECT, confirmedReliabilities, toOpportunity } from '../services/queries.js';
import { cancelRegistration, joinActivity } from '../services/registrationService.js';
import { TIME_ZONE } from '../constants.js';
import { chooseIntent } from './intent.js';
import { hasSearchEntities, normalize, parse } from './nlu.js';

const PAGE = 3;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TRANSPORT_LABEL = { own: 'your own transport', 'ride-share': 'a ride-share', public: 'public transport' };
const ASSISTANT_NOTE = 'Signed up with the ATHAR assistant';

export const emptyContext = () => ({ prefs: emptyPrefs(), lastResults: [], lastKind: null, focusId: null, page: 0, pending: null });
const emptyPrefs = () => ({ cities: [], causes: [], skills: [], days: [], timeWindow: null, timeLabel: null, dateRange: null, mode: null, urgent: false });

/* ---------------------------------------------------------------- formatting helpers */

const when = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
const firstName = (user) => (user?.fullName || '').split(' ')[0];
const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const pct = (x) => `${Math.round(x * 100)}%`;
const hourLabel = (h) => (h === 0 || h === 24 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h} am` : `${h - 12} pm`);

/* "online education in Giza this weekend, in the morning" */
function describePrefs(p) {
  const subject = [];
  if (p.urgent) subject.push('urgent');
  if (p.mode === 'Online') subject.push('online');
  if (p.mode === 'On-site') subject.push('in-person');
  if (p.causes.length) subject.push(list(p.causes.map((c) => c.toLowerCase())));
  if (p.skills.length) subject.push(list(p.skills.map((s) => s.toLowerCase())));
  const where = p.cities.length ? `in ${list(p.cities)}` : '';
  const when = [];
  if (p.dateRange) when.push(p.dateRange.label);
  if (p.days.length) when.push(`on ${list(p.days.map((d) => `${DAY_NAMES[d]}s`))}`);
  if (p.timeWindow) when.push(p.timeLabel && !p.timeLabel.includes(':') ? `in the ${p.timeLabel}` : `between ${hourLabel(p.timeWindow[0])} and ${hourLabel(p.timeWindow[1])}`);
  if (!subject.length && !where && !when.length) return '';
  const head = subject.length && (p.causes.length || p.skills.length) ? subject.join(' ') : [...subject, 'activities'].join(' ');
  return [head, where, when.join(', ')].filter(Boolean).join(' ');
}

const reply = (text, extra = {}) => ({ text, cards: [], quickReplies: [], links: [], ...extra });

/* Reasons come from the matching engine, which speaks to a logged-in volunteer; reword them for visitors. */
function reasonsFor(rank, user) {
  if (!rank) return [];
  if (user?.role === 'volunteer') return rank.reasons.slice(0, 3);
  return rank.reasons
    .filter((r) => !r.startsWith('Add your free hours'))
    .map((r) => r.replace('which is not on your profile', 'which you did not mention').replace(/^Uses your (.+) skills?$/, 'Uses $1').replace('Fits your weekly availability', 'Fits the time you asked for').replace('Partly fits your availability', 'Partly fits the time you asked for').replace('Outside your usual free hours', 'Outside the time you asked for').replace('Matches your interest in', 'Matches').replace(/^In your city \((.+)\)$/, 'In $1'))
    .slice(0, 3);
}

function opportunityCard(o, rank, user) {
  return {
    kind: 'opportunity',
    id: o.id,
    title: o.title,
    organization: o.organization.name,
    verified: o.organization.verified,
    cause: o.cause,
    city: o.city,
    mode: o.mode,
    startsAt: o.startsAt,
    when: when(o.startsAt),
    durationHours: o.durationHours,
    spotsLeft: o.spotsLeft,
    capacity: o.capacity,
    urgent: o.urgent,
    smartFill: o.smartFill,
    score: rank?.score ?? null,
    reasons: reasonsFor(rank, user),
    waitlist: rank ? rank.waitlist : o.spotsLeft === 0,
    joinable: true,
  };
}

/* ---------------------------------------------------------------- data access */

async function loadCandidates(db) {
  const { rows } = await db.query(`${OPPORTUNITY_SELECT} WHERE o.status = 'open' AND o.starts_at > now() ORDER BY o.starts_at LIMIT 300`);
  return rows.map(toOpportunity);
}

async function loadOpportunity(db, id) {
  const { rows } = await db.query(`${OPPORTUNITY_SELECT} WHERE o.id = $1`, [id]);
  return rows[0] ? toOpportunity(rows[0]) : null;
}

async function loadVolunteer(db, userId) {
  const { rows } = await db.query('SELECT city, skills, interests FROM users WHERE id = $1', [userId]);
  const slots = await db.query('SELECT weekday, start_hour, end_hour FROM availability_slots WHERE user_id = $1', [userId]);
  const mine = await db.query(
    `SELECT r.opportunity_id, r.status, o.starts_at, o.duration_hours
       FROM registrations r JOIN opportunities o ON o.id = r.opportunity_id WHERE r.user_id = $1 AND r.status <> 'cancelled'`,
    [userId],
  );
  return {
    profile: {
      city: rows[0]?.city ?? null,
      skills: rows[0]?.skills ?? [],
      interests: rows[0]?.interests ?? [],
      availability: slots.rows.map((s) => ({ weekday: s.weekday, start_hour: s.start_hour, end_hour: s.end_hour })),
    },
    busy: mine.rows.filter((r) => ['confirmed', 'attended'].includes(r.status)).map((r) => ({ startsAt: r.starts_at, durationHours: r.duration_hours })),
    joinedIds: new Set(mine.rows.map((r) => r.opportunity_id)),
  };
}

async function loadMyRegistrations(db, userId) {
  const { rows } = await db.query(
    `SELECT r.id AS reg_id, r.status AS reg_status, r.code, r.transport AS reg_transport,
            CASE WHEN r.status = 'waitlisted' THEN
              (SELECT count(*)::int FROM registrations w WHERE w.opportunity_id = r.opportunity_id AND w.status = 'waitlisted'
                  AND (w.created_at, w.id) <= (r.created_at, r.id)) END AS waitlist_position,
            x.*
       FROM registrations r JOIN (${OPPORTUNITY_SELECT}) x ON x.id = r.opportunity_id
      WHERE r.user_id = $1 AND r.status IN ('confirmed', 'waitlisted') AND x.starts_at > now() AND x.status <> 'cancelled'
      ORDER BY x.starts_at`,
    [userId],
  );
  return rows.map((r) => ({ id: r.reg_id, status: r.reg_status, code: r.code, transport: r.reg_transport, waitlistPosition: r.waitlist_position, opportunity: toOpportunity(r) }));
}

function registrationCard(r) {
  const o = r.opportunity;
  return {
    kind: 'registration',
    id: o.id,
    registrationId: r.id,
    title: o.title,
    organization: o.organization.name,
    city: o.city,
    mode: o.mode,
    startsAt: o.startsAt,
    when: when(o.startsAt),
    status: r.status,
    waitlistPosition: r.waitlistPosition,
    code: r.code,
  };
}

/* ---------------------------------------------------------------- search */

function mergePrefs(old, e, { reset = false } = {}) {
  const p = reset ? emptyPrefs() : { ...emptyPrefs(), ...old };
  if (e.cities.length) p.cities = e.cities;
  if (e.causes.length) p.causes = e.causes;
  if (e.skills.length) p.skills = e.skills;
  if (e.days.length) { p.days = e.days; if (!e.dateRange) p.dateRange = null; }
  if (e.dateRange) { p.dateRange = e.dateRange; if (!e.days.length) p.days = []; }
  if (e.timeWindow) { p.timeWindow = e.timeWindow; p.timeLabel = e.timeLabel; }
  if (e.mode) p.mode = e.mode;
  if (e.urgent) p.urgent = true;
  return p;
}

const FILTERS = {
  urgent: (p) => (p.urgent ? (o) => o.urgent : null),
  mode: (p) => (p.mode ? (o) => o.mode === p.mode : null),
  city: (p) => (p.cities.length ? (o) => o.mode === 'Online' || p.cities.includes(o.city) : null),
  cause: (p) => (p.causes.length ? (o) => p.causes.includes(o.cause) : null),
  date: (p) => (p.dateRange ? (o) => o.startsAt >= p.dateRange.from && o.startsAt < p.dateRange.to : null),
  days: (p) => (p.days.length ? (o) => p.days.includes(cairoParts(o.startsAt).weekday) : null),
  time: (p) => (p.timeWindow ? (o) => { const h = cairoParts(o.startsAt).hour; return h >= p.timeWindow[0] && h < p.timeWindow[1]; } : null),
  skills: (p) => (p.skills.length ? (o) => o.requiredSkills.some((s) => p.skills.includes(s)) : null),
};
/* When nothing matches, loosen the least important wish first, and say so. */
const RELAX_ORDER = [
  ['skills', 'the skill'], ['time', 'the time of day'], ['days', 'the day'], ['date', 'the date'],
  ['cause', 'the cause'], ['urgent', '"urgent only"'], ['mode', 'online/in-person'], ['city', 'the city'],
];

function virtualVolunteer(profile, p) {
  const v = { city: profile?.city ?? null, skills: [...(profile?.skills ?? [])], interests: [...(profile?.interests ?? [])], availability: [...(profile?.availability ?? [])] };
  if (p.cities.length) v.city = p.cities[0];
  if (p.skills.length) v.skills = [...new Set([...v.skills, ...p.skills])];
  if (p.causes.length) v.interests = p.causes;
  if (p.days.length || p.timeWindow) {
    const days = p.days.length ? p.days : [0, 1, 2, 3, 4, 5, 6];
    const [s, e] = p.timeWindow || [0, 24];
    v.availability = days.map((weekday) => ({ weekday, start_hour: s, end_hour: e }));
  }
  return v;
}

async function search({ db, user, prefs, page, now, mentioned = [] }) {
  /* Wishes carried over from earlier messages are loosened before the ones the user just said. */
  const order = [...RELAX_ORDER.filter(([k]) => !mentioned.includes(k)), ...RELAX_ORDER.filter(([k]) => mentioned.includes(k))];
  const candidates = await loadCandidates(db);
  let volunteerData = null;
  if (user?.role === 'volunteer') volunteerData = await loadVolunteer(db, user.id);

  const active = Object.keys(FILTERS).filter((k) => FILTERS[k](prefs));
  const relaxed = [];
  const apply = (keys) => candidates.filter((o) => keys.every((k) => FILTERS[k](prefs)(o)));
  let pool = apply(active);
  const ranking = (opps) => rankOpportunities(virtualVolunteer(volunteerData?.profile, prefs), opps, { now, busy: volunteerData?.busy ?? [], joinedIds: volunteerData?.joinedIds ?? new Set() });
  let ranked = ranking(pool);
  if (ranked.length === 0) {
    /* First try dropping one wish at a time (least important first); only then drop them cumulatively. */
    for (const [key, label] of order) {
      if (!active.includes(key)) continue;
      const attempt = ranking(apply(active.filter((k) => k !== key)));
      if (attempt.length) { ranked = attempt; relaxed.push(label); break; }
    }
  }
  for (const [key, label] of order) {
    if (ranked.length > 0) break;
    if (!active.includes(key)) continue;
    active.splice(active.indexOf(key), 1);
    relaxed.push(label);
    pool = apply(active);
    ranked = ranking(pool);
  }
  /* After loosening several wishes, put back any that still leave results, so we only drop what we must. */
  if (relaxed.length > 1) {
    for (const [key, label] of order) {
      if (!relaxed.includes(label) || active.includes(key)) continue;
      const attempt = ranking(apply([...active, key]));
      if (attempt.length) { active.push(key); ranked = attempt; relaxed.splice(relaxed.indexOf(label), 1); }
    }
  }
  return { ranked, total: ranked.length, slice: ranked.slice(page * PAGE, page * PAGE + PAGE), relaxed, profile: volunteerData?.profile ?? null };
}

/* ---------------------------------------------------------------- resolving "the second one", "the beach one" */

const titleWords = (t) => normalize(t).split(' ').filter((w) => w.length >= 4 && !['with', 'from', 'into', 'your', 'this', 'that', 'help', 'volunteers'].includes(w));

function matchByTitle(text, items) {
  const tokens = new Set(normalize(text).split(' '));
  let best = null;
  let bestScore = 0;
  let tie = false;
  for (const item of items) {
    const score = titleWords(item.title).filter((w) => tokens.has(w)).length;
    if (score > bestScore) { best = item; bestScore = score; tie = false; } else if (score && score === bestScore) tie = true;
  }
  return bestScore > 0 && !tie ? best : null;
}

function pickFromList(entities, ctx, text) {
  const items = ctx.lastResults || [];
  if (entities.ordinal && items.length) {
    if (entities.ordinal === 'last') return items[items.length - 1];
    if (entities.ordinal === 'this') return items.find((i) => i.id === ctx.focusId) || (items.length === 1 ? items[0] : null);
    return items[Number(entities.ordinal) - 1] || null;
  }
  return matchByTitle(text, items) || (ctx.focusId ? items.find((i) => i.id === ctx.focusId) : null) || null;
}

/* ---------------------------------------------------------------- plain-language decision reasons */

function explainDecision(decision, opp) {
  switch (decision?.reason) {
    case 'spot_available': return 'There was a free place when you signed up.';
    case 'overbooked_to_cover_expected_no_shows':
      return `The activity was full, but from past attendance there was only a ${pct(decision.probability ?? 0)} chance that enough people would turn up, so Smart Fill confirmed you as an extra volunteer.`;
    case 'full': return `All ${opp.capacity} places are taken${opp.smartFill ? '' : ' and this activity does not use Smart Fill'}, so you are on the waitlist. You will be confirmed automatically if someone cancels.`;
    case 'target_confidence_met': return `All places are taken and the volunteers already confirmed have a strong attendance record (${pct(decision.probability ?? 0.9)} chance that enough turn up), so you are on the waitlist. You will be confirmed automatically if a place frees up.`;
    case 'overbook_limit_reached': return 'Smart Fill has already accepted the maximum number of extra volunteers for this activity, so you are on the waitlist. You will be confirmed automatically if a place frees up.';
    case 'spot_freed_by_cancellation': return 'Someone cancelled, so you were moved up from the waitlist and confirmed.';
    case 'capacity_or_policy_changed': return 'The organisation added places or turned on Smart Fill, which moved you up from the waitlist.';
    default: return '';
  }
}

const friendlyError = (err) => (err instanceof AppError && err.status < 500 ? err.message : null);

/* ---------------------------------------------------------------- the agent */

export async function respond({ pool, user, text, context, action = null, now = new Date() }) {
  const ctx = { ...emptyContext(), ...(context || {}) };
  ctx.prefs = { ...emptyPrefs(), ...(ctx.prefs || {}) };
  const parsed = parse(text, { now });
  const e = parsed.entities;
  const out = { context: ctx, changed: false, understood: true, intent: null };

  /* 0. Buttons on cards send an explicit action with the id, so nothing has to be guessed from the text. */
  if (action) {
    ctx.pending = null;
    out.intent = `button_${action.type}`;
    const args = { pool, user, ctx, parsed, now, out };
    if (action.type === 'join') return finish(out, await join({ ...args, forcedId: action.id }));
    if (action.type === 'details') return finish(out, await details({ ...args, forcedId: action.id }));
    if (action.type === 'cancel') return finish(out, await cancel({ ...args, forcedRegistrationId: action.id }));
  }

  /* 1. Answers to a question the assistant asked (confirmations). */
  if (ctx.pending) {
    const pending = ctx.pending;
    ctx.pending = null;
    const confirmed = e.yes || (pending.type === 'join' && e.transport && !e.no);
    if (confirmed) {
      out.intent = `confirm_${pending.type}`;
      if (pending.type === 'join') return finish(out, await doJoin({ pool, user, ctx, opportunityId: pending.opportunityId, transport: e.transport || pending.transport || null, out }));
      if (pending.type === 'cancel') return finish(out, await doCancel({ pool, user, ctx, registrationId: pending.registrationId, out }));
      if (pending.type === 'save_prefs') return finish(out, await doSave({ pool, user, changes: pending.changes, out }));
    }
    if (e.no && Object.keys(parsed.intents).filter((k) => k !== 'thanks').length === 0) {
      out.intent = `decline_${pending.type}`;
      const msg = { join: 'No problem, I did not sign you up.', cancel: 'OK, your place is kept.', save_prefs: 'OK, I will only use these for this chat.' }[pending.type];
      return finish(out, reply(msg, { quickReplies: defaultQuickReplies(user) }));
    }
    /* Anything else: drop the question and treat the message normally. */
  }

  const intent = chooseIntent(parsed, user);
  out.intent = intent || 'fallback';
  const r = await handle(intent, { pool, user, ctx, parsed, now, out });
  return finish(out, r);
}

function finish(out, r) {
  out.reply = r;
  out.context.lastResults = (out.context.lastResults || []).slice(0, 5);
  return out;
}

function defaultQuickReplies(user) {
  if (user?.role === 'ngo') return [{ label: 'How are my activities doing?', send: 'How are my activities doing?' }, { label: 'Which need more volunteers?', send: 'Which activities need more volunteers?' }];
  if (user?.role === 'admin') return [{ label: 'Organisations to verify', send: 'Which organisations are waiting for verification?' }];
  const q = [{ label: 'Find something for me', send: 'Find activities for me' }, { label: 'This weekend', send: 'Anything this weekend?' }, { label: 'Online only', send: 'Online activities' }];
  if (user?.role === 'volunteer') q.push({ label: 'My sign-ups', send: 'What am I signed up for?' });
  return q;
}

async function handle(intent, args) {
  const { user, ctx, parsed } = args;
  switch (intent) {
    case 'greet': {
      const name = firstName(user);
      const intro = user?.role === 'ngo'
        ? 'I can check whether your activities will get enough volunteers and point you to the ones at risk.'
        : user?.role === 'admin'
          ? 'I can show you organisations waiting for verification.'
          : 'Tell me what you like, where you are and when you are free, and I will find activities that fit. I can also sign you up.';
      return reply(`Hi${name ? ` ${name}` : ''}! I'm the ATHAR assistant. ${intro}`, { quickReplies: defaultQuickReplies(user) });
    }
    case 'thanks': return reply('You are welcome! Anything else I can find for you?', { quickReplies: defaultQuickReplies(user) });
    case 'help': return help(user);
    case 'about': return reply('I am the ATHAR assistant, a built-in helper (not a person). I understand short messages in English and Egyptian Arabic, match them against live activities with the same scoring the Discover page uses, and can sign you up, cancel, or save your preferences after you confirm. I never act without asking first.', { quickReplies: defaultQuickReplies(user) });
    case 'smartfill': return reply('Two parts work together. Matching scores each activity out of 100: skills 30%, fit with your free hours 20%, location 15%, cause 15%, urgency 10% and a verified NGO 10%. Smart Fill helps organisations: it estimates each volunteer\'s chance of turning up from their attendance history and, when an activity is full but there is less than a 90% chance enough people will come, it confirms a few extra volunteers (never more than 125% of the places).', { links: [{ label: 'Read more on the About page', to: '/about' }] });
    case 'reset':
      Object.assign(ctx, emptyContext());
      return reply('Done, I cleared this conversation\'s preferences. What are you looking for?', { quickReplies: defaultQuickReplies(user) });
    case 'find': return find(args);
    case 'details': return details(args);
    case 'explain': return explain(args);
    case 'join': return join(args);
    case 'my_signups': return mySignups(args);
    case 'cancel': return cancel(args);
    case 'why_status': return whyStatus(args);
    case 'save_prefs': return savePrefs(args);
    case 'ngo_status': return ngoStatus(args, false);
    case 'ngo_needs': return ngoStatus(args, true);
    case 'post_help':
      if (user?.role === 'ngo') return reply('You can post a new activity from the form. Turn on Smart Fill if you usually get no-shows.', { links: [{ label: 'Post an activity', to: '/post' }] });
      return reply('Posting activities is for organisation accounts. Register as an organisation to post one.', { links: [{ label: 'Create an account', to: '/register' }] });
    case 'admin_pending': return adminPending(args);
    default: {
      args.out.understood = false;
      if (parsed.entities.yes || parsed.entities.no) return reply('There was nothing waiting for an answer. What would you like to do?', { quickReplies: defaultQuickReplies(user) });
      return reply('Sorry, I did not catch that. Try something like "teaching in Giza on Saturday morning", "anything online this week", "sign me up for the first one" or "what am I signed up for?".', { quickReplies: defaultQuickReplies(user) });
    }
  }
}

function help(user) {
  const lines = {
    volunteer: 'I can: find activities that fit your skills, city, causes and free time ("medical in Cairo after 5pm"); sign you up ("join the second one"); show and cancel your sign-ups; explain why you were confirmed or waitlisted; and save what you tell me to your profile ("remember I live in Giza and I\'m free on Fridays").',
    ngo: 'I can: forecast whether each of your activities will get enough volunteers, list the ones that need more people, and explain how Smart Fill works.',
    admin: 'I can list organisations waiting for verification and explain how matching and Smart Fill work.',
  }[user?.role] || 'I can find activities by skill, city, cause and time ("teaching in Giza this weekend", "online health activities"), explain how matching works, and once you log in as a volunteer I can sign you up for you.';
  return reply(lines, { quickReplies: defaultQuickReplies(user) });
}

/* ---- find */
async function find({ pool, user, ctx, parsed, now, out }) {
  const e = parsed.entities;
  const refining = hasSearchEntities(e);
  const wantsMore = !refining && /\b(more|others?|else|next)\b|كمان|غير/.test(parsed.text) && ctx.lastKind === 'opportunities';
  /* A message naming two or more kinds of wish is a new search; one wish (or "what about ...") refines the last one. */
  const kinds = [e.cities.length, e.causes.length, e.skills.length, e.days.length || e.dateRange, e.timeWindow, e.mode, e.urgent].filter(Boolean).length;
  const refineWords = /\b(what about|how about|instead|only|also|too|as well)\b|بدل|بس|كمان/.test(parsed.text);
  ctx.prefs = mergePrefs(ctx.prefs, e, { reset: kinds >= 2 && !refineWords });
  ctx.page = wantsMore ? (ctx.page || 0) + 1 : 0;

  const mentioned = [e.cities.length && 'city', e.causes.length && 'cause', e.skills.length && 'skills', e.days.length && 'days', e.dateRange && 'date', e.timeWindow && 'time', e.mode && 'mode', e.urgent && 'urgent'].filter(Boolean);
  const res = await search({ db: pool, user, prefs: ctx.prefs, page: ctx.page, now, mentioned });
  const described = describePrefs(ctx.prefs);
  if (res.total === 0) {
    ctx.lastResults = []; ctx.lastKind = 'opportunities';
    return reply('There are no open activities I can offer right now that you have not already joined. New ones are posted often, so check back soon.', { links: [{ label: 'Browse all activities', to: '/' }] });
  }
  if (res.slice.length === 0) {
    ctx.page = 0;
    return reply(`That is everything${described ? ` for ${described}` : ''}. Want to change something, for example the day or the city?`, { quickReplies: [{ label: 'Start over', send: 'start over' }, ...defaultQuickReplies(user).slice(0, 2)] });
  }
  ctx.lastResults = res.slice.map((r) => ({ id: r.opportunity.id, title: r.opportunity.title }));
  ctx.lastKind = 'opportunities';
  ctx.focusId = res.slice.length === 1 ? res.slice[0].opportunity.id : null;

  let lead;
  if (res.relaxed.length) { const rest = describePrefs(stripRelaxed(ctx.prefs, res.relaxed)); lead = `Nothing matched everything, so I ignored ${list(res.relaxed)}. Closest matches${rest ? ` (${rest})` : ''}:`; }
  else if (wantsMore) lead = `More${described ? ` for ${described}` : ''}:`;
  else lead = described ? `Here ${res.total === 1 ? 'is the best match' : `are the best matches (${res.total} found)`} for ${described}:` : 'Here are the activities that fit you best right now:';

  const profileHint = user?.role === 'volunteer' && res.profile && !res.profile.availability.length && !ctx.prefs.days.length && !ctx.prefs.timeWindow
    ? '\nTip: tell me when you are usually free (for example "remember I\'m free on Fridays in the evening") and I can rank these better.' : '';
  const quick = [{ label: 'Join the first', send: 'join the first one' }];
  if (res.total > (ctx.page + 1) * PAGE) quick.push({ label: 'Show more', send: 'show more' });
  if (ctx.prefs.mode !== 'Online') quick.push({ label: 'Online only', send: 'online only' });
  if (user?.role === 'volunteer' && (e.cities.length || e.causes.length || e.skills.length || e.days.length)) quick.push({ label: 'Save to my profile', send: 'save these preferences' });
  quick.push({ label: 'Start over', send: 'start over' });
  out.changed = false;
  return reply((profileHint ? lead.replace(/:$/, '.') : lead) + profileHint, { cards: res.slice.map((r) => opportunityCard(r.opportunity, r, user)), quickReplies: quick.slice(0, 4) });
}

function stripRelaxed(prefs, relaxed) {
  const p = { ...prefs };
  const map = { 'the skill': ['skills', []], 'the time of day': ['timeWindow', null], 'the day': ['days', []], 'the date': ['dateRange', null], 'the cause': ['causes', []], '"urgent only"': ['urgent', false], 'online/in-person': ['mode', null], 'the city': ['cities', []] };
  for (const r of relaxed) { const [k, v] = map[r]; p[k] = v; }
  return p;
}

/* ---- details / explain */
async function details({ pool, user, ctx, parsed, forcedId }) {
  const item = forcedId ? { id: forcedId } : pickFromList(parsed.entities, ctx, parsed.text);
  if (!item) return reply('Which one do you mean? Search first, then say "the first one" or part of its name.', { quickReplies: defaultQuickReplies(user) });
  const opp = await loadOpportunity(pool, item.id);
  if (!opp) return reply('That activity is no longer available.');
  ctx.focusId = opp.id;
  return reply(`${opp.title}, by ${opp.organization.name}. ${opp.description}`, { cards: [opportunityCard(opp)], quickReplies: [{ label: 'Sign me up', send: 'sign me up for this one' }, { label: 'Why this one?', send: 'why this one?' }] });
}

async function explain({ pool, user, ctx, parsed, now }) {
  const item = pickFromList(parsed.entities, ctx, parsed.text) || (ctx.lastResults?.length ? ctx.lastResults[0] : null);
  if (!item || ctx.lastKind !== 'opportunities') return handle('smartfill', { pool, user, ctx, parsed, now });
  const res = await search({ db: pool, user, prefs: emptyPrefs(), page: 0, now });
  const found = res.ranked.find((r) => r.opportunity.id === item.id);
  const opp = found?.opportunity || await loadOpportunity(pool, item.id);
  if (!opp) return reply('That activity is no longer available.');
  ctx.focusId = opp.id;
  const fromSearch = await search({ db: pool, user, prefs: ctx.prefs, page: 0, now });
  const r = fromSearch.ranked.find((x) => x.opportunity.id === item.id) || found;
  if (!r) return reply(`"${opp.title}" is not something I would suggest to you right now (you may already be signed up, or it clashes with another activity).`);
  const parts = Object.entries(r.parts).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ');
  return reply(`"${opp.title}" scored ${r.score}/100. ${r.reasons.join('. ')}. Breakdown: ${parts}.`, { quickReplies: [{ label: 'Sign me up', send: 'sign me up for this one' }] });
}

/* ---- join */
async function join({ pool, user, ctx, parsed, now, out, forcedId }) {
  const e = parsed.entities;
  let item = forcedId ? { id: forcedId } : pickFromList(e, ctx, parsed.text);
  if (!item && !ctx.lastResults?.length) {
    const candidates = await loadCandidates(pool);
    const byTitle = matchByTitle(parsed.text, candidates);
    if (byTitle) item = { id: byTitle.id, title: byTitle.title };
  }
  if (!item) {
    if (hasSearchEntities(e)) {
      const found = await find({ pool, user, ctx, parsed, now, out });
      found.text = `${found.text} Which one should I sign you up for?`;
      return found;
    }
    return reply(ctx.lastResults?.length ? 'Which one? Say "the first", "the second" or part of its name.' : 'Tell me what kind of activity you want first, for example "food drives in Cairo this week".', { quickReplies: ctx.lastResults?.length ? ctx.lastResults.map((r, i) => ({ label: `#${i + 1} ${r.title.slice(0, 24)}`, send: `join number ${i + 1}` })).slice(0, 3) : defaultQuickReplies(user) });
  }
  ctx.focusId = item.id;
  const opp = await loadOpportunity(pool, item.id);
  if (!opp || opp.status !== 'open' || new Date(opp.startsAt) <= now) return reply('Sorry, that activity is no longer open for sign-ups.');

  if (!user) {
    return reply(`To join "${opp.title}" please log in or create a volunteer account. It takes a minute and I will keep this chat.`, { cards: [opportunityCard(opp)], links: [{ label: 'Log in', to: '/login' }, { label: 'Create an account', to: '/register' }] });
  }
  if (user.role !== 'volunteer') return reply(`Only volunteer accounts can join activities. You are logged in as ${user.role === 'ngo' ? 'an organisation' : 'an admin'}.`, { links: [{ label: 'View the activity', to: `/opportunities/${opp.id}` }] });

  const probs = await confirmedReliabilities(pool, opp.id);
  const preview = decideAcceptance({ capacity: opp.capacity, smartFill: opp.smartFill, confirmedProbs: probs });
  const outcome = preview.accept ? (preview.reason === 'spot_available' ? `${opp.spotsLeft} place${opp.spotsLeft === 1 ? '' : 's'} left, so you should be confirmed straight away.` : 'It is full, but Smart Fill would confirm you as an extra volunteer.') : 'It is full right now, so you would join the waitlist.';
  ctx.pending = { type: 'join', opportunityId: opp.id, title: opp.title, transport: e.transport || null };
  const travel = opp.mode === 'Online' ? '' : e.transport ? ` You will travel by ${TRANSPORT_LABEL[e.transport]}.` : ' How will you get there?';
  const quick = opp.mode === 'Online' || e.transport
    ? [{ label: 'Yes, sign me up', send: 'yes' }, { label: 'No', send: 'no' }]
    : [{ label: 'Yes, own transport', send: 'yes, own transport' }, { label: 'Yes, public transport', send: 'yes, public transport' }, { label: 'Yes, need a ride', send: 'yes, ride-share' }, { label: 'No', send: 'no' }];
  return reply(`Sign you up for "${opp.title}" on ${when(opp.startsAt)} (${opp.mode === 'Online' ? 'online' : opp.city})? ${outcome}${travel}`, { cards: [opportunityCard(opp)], quickReplies: quick });
}

async function doJoin({ pool, user, ctx, opportunityId, transport, out }) {
  if (user?.role !== 'volunteer') return reply('Please log in as a volunteer to sign up.', { links: [{ label: 'Log in', to: '/login' }] });
  const opp = await loadOpportunity(pool, opportunityId);
  if (!opp) return reply('Sorry, that activity is no longer available.');
  try {
    const { registration, decision } = await joinActivity(pool, { userId: user.id, opportunityId, transport: opp.mode === 'Online' ? null : transport, notes: ASSISTANT_NOTE });
    out.changed = true;
    ctx.lastResults = (ctx.lastResults || []).filter((r) => r.id !== opportunityId);
    ctx.focusId = null;
    const status = registration.status === 'confirmed' ? 'You are confirmed' : 'You are on the waitlist';
    return reply(`${status} for "${opp.title}" on ${when(opp.startsAt)}. ${explainDecision(decision, opp)} Your code is ${registration.code}.`, {
      links: [{ label: 'My activities', to: '/my-activities' }, { label: 'Activity details', to: `/opportunities/${opp.id}` }],
      quickReplies: [{ label: 'Find another', send: 'show more' }, { label: 'My sign-ups', send: 'What am I signed up for?' }],
    });
  } catch (err) {
    const msg = friendlyError(err);
    if (!msg) throw err;
    return reply(`I could not sign you up: ${msg}`, { quickReplies: [{ label: 'My sign-ups', send: 'What am I signed up for?' }, { label: 'Find something else', send: 'show more' }] });
  }
}

/* ---- my sign-ups, cancel, why */
async function mySignups({ pool, user, ctx }) {
  if (user?.role !== 'volunteer') return reply(user ? 'Sign-ups belong to volunteer accounts.' : 'Log in as a volunteer and I will show your sign-ups.', { links: user ? [] : [{ label: 'Log in', to: '/login' }] });
  const regs = await loadMyRegistrations(pool, user.id);
  ctx.lastKind = 'registrations';
  ctx.lastResults = regs.slice(0, 5).map((r) => ({ id: r.opportunity.id, title: r.opportunity.title, registrationId: r.id }));
  if (!regs.length) return reply('You have no upcoming sign-ups yet. Want me to find something?', { quickReplies: defaultQuickReplies(user).slice(0, 3) });
  const confirmed = regs.filter((r) => r.status === 'confirmed').length;
  const waiting = regs.length - confirmed;
  const quick = [{ label: 'Cancel one', send: 'cancel one of them' }];
  if (waiting) quick.unshift({ label: 'Why waitlisted?', send: 'why am I waitlisted?' });
  return reply(`You have ${regs.length} upcoming sign-up${regs.length === 1 ? '' : 's'}: ${confirmed} confirmed${waiting ? `, ${waiting} on the waitlist` : ''}.`, { cards: regs.slice(0, 5).map(registrationCard), quickReplies: quick, links: [{ label: 'Open My activities', to: '/my-activities' }] });
}

async function resolveRegistration({ pool, user, ctx, parsed, filter = () => true, forcedRegistrationId }) {
  const regs = (await loadMyRegistrations(pool, user.id)).filter(filter);
  const e = parsed.entities;
  let target = forcedRegistrationId ? regs.find((r) => r.id === forcedRegistrationId) || null : null;
  if (forcedRegistrationId) return { target, regs };
  if (e.ordinal && ctx.lastKind === 'registrations' && ctx.lastResults?.length) {
    const item = pickFromList(e, ctx, parsed.text);
    target = item && regs.find((r) => r.id === item.registrationId);
  }
  if (!target && e.ordinal && ctx.lastKind === 'opportunities') {
    const item = pickFromList(e, ctx, parsed.text);
    target = item && regs.find((r) => r.opportunity.id === item.id);
  }
  if (!target) {
    const t = matchByTitle(parsed.text, regs.map((r) => ({ id: r.id, title: r.opportunity.title })));
    target = t && regs.find((r) => r.id === t.id);
  }
  if (!target && ctx.focusId) target = regs.find((r) => r.opportunity.id === ctx.focusId);
  if (!target && regs.length === 1) [target] = regs;
  return { target, regs };
}

async function cancel(args) {
  const { pool, user, ctx, parsed, forcedRegistrationId } = args;
  if (user?.role !== 'volunteer') return reply(user ? 'Only volunteers have sign-ups to cancel.' : 'Log in as a volunteer first.', { links: user ? [] : [{ label: 'Log in', to: '/login' }] });
  const { target, regs } = await resolveRegistration({ pool, user, ctx, parsed, forcedRegistrationId });
  if (!regs.length) return reply('You have no upcoming sign-ups to cancel.');
  if (!target) {
    ctx.lastKind = 'registrations';
    ctx.lastResults = regs.slice(0, 5).map((r) => ({ id: r.opportunity.id, title: r.opportunity.title, registrationId: r.id }));
    return reply('Which sign-up should I cancel?', { cards: regs.slice(0, 5).map(registrationCard), quickReplies: regs.slice(0, 3).map((r, i) => ({ label: `Cancel #${i + 1}`, send: `cancel number ${i + 1}` })) });
  }
  ctx.pending = { type: 'cancel', registrationId: target.id, title: target.opportunity.title };
  const extra = target.status === 'confirmed' ? ' Your place will go to the next person on the waitlist.' : '';
  return reply(`Cancel your ${target.status} place for "${target.opportunity.title}" on ${when(target.opportunity.startsAt)}?${extra}`, { cards: [registrationCard(target)], quickReplies: [{ label: 'Yes, cancel it', send: 'yes' }, { label: 'No, keep it', send: 'no' }] });
}

async function doCancel({ pool, user, registrationId, out }) {
  if (user?.role !== 'volunteer') return reply('Please log in as a volunteer.');
  try {
    const { registration, promoted } = await cancelRegistration(pool, { registrationId, actor: user });
    out.changed = true;
    const { rows } = await pool.query('SELECT title FROM opportunities WHERE id = $1', [registration.opportunity_id]);
    return reply(`Cancelled your place for "${rows[0]?.title ?? 'the activity'}".${promoted.length ? ' The next volunteer on the waitlist has been confirmed in your place.' : ''}`, { quickReplies: [{ label: 'Find something else', send: 'Find activities for me' }, { label: 'My sign-ups', send: 'What am I signed up for?' }] });
  } catch (err) {
    const msg = friendlyError(err);
    if (!msg) throw err;
    return reply(`I could not cancel it: ${msg}`);
  }
}

async function whyStatus(args) {
  const { pool, user, ctx, parsed } = args;
  if (user?.role !== 'volunteer') return handle('smartfill', args);
  const waitlistedOnly = /waitlist|انتظار/.test(parsed.text);
  let { target, regs } = await resolveRegistration({ pool, user, ctx, parsed, filter: waitlistedOnly ? (r) => r.status === 'waitlisted' : () => true });
  if (!regs.length) return reply(waitlistedOnly ? 'Good news: you are not on any waitlist right now.' : 'You have no upcoming sign-ups.', { quickReplies: [{ label: 'My sign-ups', send: 'What am I signed up for?' }] });
  if (!target && regs.length) [target] = regs;
  const { rows } = await pool.query(`SELECT event, detail FROM registration_events WHERE registration_id = $1 AND event IN ('confirmed', 'waitlisted', 'promoted') ORDER BY id DESC LIMIT 1`, [target.id]);
  const ev = rows[0];
  const decision = ev?.event === 'promoted' ? { reason: ev.detail?.reason } : ev?.detail?.decision;
  const why = explainDecision(decision, target.opportunity) || (target.status === 'confirmed' ? 'There was a free place when you signed up.' : 'The activity was full when you signed up.');
  const position = target.status === 'waitlisted' && target.waitlistPosition ? ` You are number ${target.waitlistPosition} on the waitlist.` : '';
  return reply(`"${target.opportunity.title}": you are ${target.status}. ${why}${position}`, { cards: [registrationCard(target)] });
}

/* ---- save preferences to the profile */
function buildChanges(e, prefs) {
  const src = hasSearchEntities(e) ? mergePrefs(emptyPrefs(), e) : prefs;
  const changes = {};
  if (src.cities.length) changes.city = src.cities[0];
  if (src.skills.length) changes.skills = src.skills;
  if (src.causes.length) changes.interests = src.causes;
  if (src.days.length) changes.availability = { days: src.days, window: src.timeWindow || [9, 17] };
  return changes;
}

function describeChanges(c) {
  const bits = [];
  if (c.city) bits.push(`city: ${c.city}`);
  if (c.skills) bits.push(`add skill${c.skills.length > 1 ? 's' : ''}: ${list(c.skills)}`);
  if (c.interests) bits.push(`add interest${c.interests.length > 1 ? 's' : ''}: ${list(c.interests)}`);
  if (c.availability) bits.push(`free on ${list(c.availability.days.map((d) => DAY_NAMES[d]))} from ${hourLabel(c.availability.window[0])} to ${hourLabel(c.availability.window[1])}`);
  return bits.join('; ');
}

async function savePrefs(args) {
  const { user, ctx, parsed } = args;
  const e = parsed.entities;
  const strong = (parsed.intents.save_prefs || 0) >= 3;
  /* "I'm a nurse in Alexandria" is mostly a search; offer to save rather than asking straight away. */
  if (!strong && hasSearchEntities(e)) return find(args);
  const changes = buildChanges(e, ctx.prefs);
  ctx.prefs = mergePrefs(ctx.prefs, e);
  if (!Object.keys(changes).length) {
    const windowOnly = e.timeWindow && !e.days.length;
    return reply(windowOnly ? 'Which days are you free at that time? For example "remember I\'m free on Fridays and Saturdays in the evening".' : 'What should I remember? For example "remember I live in Giza, I\'m a teacher and I\'m free on Saturday mornings".');
  }
  if (user?.role !== 'volunteer') {
    return reply(`I will use these for this chat (${describeChanges(changes)}). Saving them to a profile needs a volunteer account.`, { quickReplies: [{ label: 'Find matches', send: 'find activities for me' }], links: user ? [] : [{ label: 'Create an account', to: '/register' }] });
  }
  ctx.pending = { type: 'save_prefs', changes };
  return reply(`Save this to your profile? ${describeChanges(changes)}.${changes.availability ? ' This replaces your free hours on those days.' : ''}`, { quickReplies: [{ label: 'Yes, save', send: 'yes' }, { label: 'No', send: 'no' }] });
}

async function doSave({ pool, user, changes, out }) {
  if (user?.role !== 'volunteer') return reply('Please log in as a volunteer to save preferences.');
  await withTransaction(pool, async (db) => {
    const { rows } = await db.query('SELECT skills, interests FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    const skills = changes.skills ? [...new Set([...rows[0].skills, ...changes.skills])].slice(0, 10) : rows[0].skills;
    const interests = changes.interests ? [...new Set([...rows[0].interests, ...changes.interests])].slice(0, 5) : rows[0].interests;
    await db.query('UPDATE users SET city = COALESCE($2, city), skills = $3, interests = $4, updated_at = now() WHERE id = $1', [user.id, changes.city ?? null, skills, interests]);
    if (changes.availability) {
      const [s, e] = changes.availability.window;
      for (const day of changes.availability.days) {
        await db.query('DELETE FROM availability_slots WHERE user_id = $1 AND weekday = $2', [user.id, day]);
        await db.query('INSERT INTO availability_slots (user_id, weekday, start_hour, end_hour) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [user.id, day, s, Math.max(e, s + 1)]);
      }
    }
  });
  out.changed = true;
  return reply('Saved to your profile. Your recommendations now use it.', { links: [{ label: 'View my profile', to: '/profile' }], quickReplies: [{ label: 'Find matches now', send: 'find activities for me' }] });
}

/* ---- organisations and admins */
async function ngoStatus({ pool, user, ctx }, onlyAtRisk) {
  if (user?.role !== 'ngo') return reply('Activity forecasts are for organisation accounts. As a volunteer I can find activities for you instead.', { quickReplies: defaultQuickReplies(user) });
  const { rows } = await pool.query(
    `${OPPORTUNITY_SELECT} WHERE org.owner_id = $1 AND o.status = 'open' AND o.starts_at > now() ORDER BY o.starts_at LIMIT 20`,
    [user.id],
  );
  if (!rows.length) return reply('You have no upcoming open activities.', { links: [{ label: 'Post an activity', to: '/post' }] });
  const items = [];
  for (const row of rows) {
    const opp = toOpportunity(row);
    const plan = fillPlan({ capacity: opp.capacity, smartFill: opp.smartFill, confirmedProbs: await confirmedReliabilities(pool, opp.id) });
    items.push({ opp, plan });
  }
  const shown = (onlyAtRisk ? items.filter((i) => i.plan.probabilityOfEnoughVolunteers < 0.9) : items)
    .sort((a, b) => a.plan.probabilityOfEnoughVolunteers - b.plan.probabilityOfEnoughVolunteers).slice(0, 5);
  ctx.lastKind = 'forecast';
  ctx.lastResults = shown.map((i) => ({ id: i.opp.id, title: i.opp.title }));
  if (!shown.length) return reply(`Good news: all ${items.length} upcoming activities have at least a 90% chance of getting enough volunteers.`, { links: [{ label: 'Open dashboard', to: '/ngo' }] });
  const atRisk = items.filter((i) => i.plan.probabilityOfEnoughVolunteers < 0.9).length;
  const cards = shown.map(({ opp, plan }) => ({
    kind: 'forecast', id: opp.id, title: opp.title, when: when(opp.startsAt), startsAt: opp.startsAt, city: opp.city, mode: opp.mode,
    confirmed: plan.confirmed, capacity: opp.capacity, probability: plan.probabilityOfEnoughVolunteers, advice: plan.advice, smartFill: opp.smartFill,
  }));
  const lead = onlyAtRisk
    ? `${atRisk} of your ${items.length} upcoming activities ${atRisk === 1 ? 'is' : 'are'} below the 90% target. Most at risk first:`
    : `Forecast for your ${items.length} upcoming activit${items.length === 1 ? 'y' : 'ies'} (${atRisk} below the 90% target), most at risk first:`;
  return reply(lead, { cards, links: [{ label: 'Open dashboard', to: '/ngo' }] });
}

async function adminPending({ pool, user }) {
  if (user?.role !== 'admin') return reply('Verifying organisations is done by ATHAR admins. Verified organisations show a badge on their activities.');
  const { rows } = await pool.query('SELECT name, city, created_at FROM organizations WHERE verified = false ORDER BY created_at LIMIT 10');
  if (!rows.length) return reply('No organisations are waiting for verification.', { links: [{ label: 'Open admin page', to: '/admin' }] });
  return reply(`${rows.length} organisation${rows.length === 1 ? ' is' : 's are'} waiting: ${list(rows.map((r) => `${r.name}${r.city ? ` (${r.city})` : ''}`))}.`, { links: [{ label: 'Review on the admin page', to: '/admin' }] });
}
