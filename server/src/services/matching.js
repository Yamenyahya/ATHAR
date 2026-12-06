/*
 * Match-score ranking (pure functions). Documented criteria, all scored 0..1 and combined with fixed weights:
 *
 *   skill         0.30  share of the activity's required skills the volunteer has (no required skills: 0.6)
 *   availability  0.20  share of the activity's hours that fall inside the volunteer's free slots (unknown: 0.5)
 *   location      0.15  same city 1.0, online 0.8, Cairo<->Giza 0.7, other city 0.1 (unknown city: 0.5)
 *   cause         0.15  matches a declared interest 1.0, no interests declared 0.5, otherwise 0.2
 *   urgency       0.10  0.6 if marked urgent + 0.4 x share of confirmed places still empty
 *   trust         0.10  verified NGO 1.0, pending verification 0.4
 *
 * Hard rules: activities that clash with a confirmed registration, that already started, are cancelled or
 * already joined are removed. Full activities stay visible (a waitlist is still useful) with a 15% penalty.
 * Neutral values for missing data keep the ranking usable for brand-new volunteers (cold start).
 */
import { TIME_ZONE } from '../constants.js';

export const WEIGHTS = { skill: 0.3, availability: 0.2, location: 0.15, cause: 0.15, urgency: 0.1, trust: 0.1 };
export const FULL_PENALTY = 0.85;

const NEIGHBOURS = { 'Cairo|Giza': 0.7, 'Giza|Cairo': 0.7 };
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/* Weekday (0 = Sunday) and decimal hour of a date in Cairo local time. */
export function cairoParts(date) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(new Date(date));
  const get = (type) => parts.find((p) => p.type === type).value;
  return { weekday: WEEKDAYS[get('weekday')], hour: Number(get('hour')) % 24 + Number(get('minute')) / 60 };
}

export const overlaps = (aStart, aEnd, bStart, bEnd) => new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd);
export const endOf = (startsAt, durationHours) => new Date(new Date(startsAt).getTime() + durationHours * 3_600_000);

function mergeIntervals(slots) {
  const sorted = slots.map((s) => [s.start_hour ?? s.startHour, s.end_hour ?? s.endHour]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [s, e] of sorted) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}

export function availabilityFit(slots, startsAt, durationHours) {
  if (!slots || slots.length === 0) return null; // unknown
  const { weekday, hour } = cairoParts(startsAt);
  const start = hour;
  const end = Math.min(hour + durationHours, 24);
  if (end <= start) return 0;
  const todays = mergeIntervals(slots.filter((s) => (s.weekday) === weekday));
  const covered = todays.reduce((sum, [s, e]) => sum + Math.max(0, Math.min(e, end) - Math.max(s, start)), 0);
  return Math.min(covered / (end - start), 1);
}

export function locationFit(volunteerCity, opp) {
  if (opp.mode === 'Online') return 0.8;
  if (!volunteerCity) return 0.5;
  if (volunteerCity === opp.city) return 1;
  return NEIGHBOURS[`${volunteerCity}|${opp.city}`] ?? 0.1;
}

export function scoreOpportunity(volunteer, opp) {
  const required = opp.requiredSkills || [];
  const have = volunteer.skills || [];
  const matched = required.filter((s) => have.includes(s));
  const skill = required.length === 0 ? 0.6 : matched.length / required.length;

  const availability = availabilityFit(volunteer.availability, opp.startsAt, opp.durationHours);
  const location = locationFit(volunteer.city, opp);

  const interests = volunteer.interests || [];
  const cause = interests.length === 0 ? 0.5 : interests.includes(opp.cause) ? 1 : 0.2;

  const empty = Math.max(0, Math.min(1, (opp.capacity - opp.confirmedCount) / opp.capacity));
  const urgency = (opp.urgent ? 0.6 : 0) + 0.4 * empty;
  const trust = opp.organizationVerified ? 1 : 0.4;

  const parts = { skill, availability: availability ?? 0.5, location, cause, urgency, trust };
  let total = Object.entries(WEIGHTS).reduce((sum, [k, w]) => sum + w * parts[k], 0);
  const full = opp.confirmedCount >= opp.capacity;
  if (full) total *= FULL_PENALTY;

  const reasons = [];
  if (matched.length) reasons.push(`Uses your ${matched.join(' and ')} skill${matched.length > 1 ? 's' : ''}`);
  else if (required.length === 0) reasons.push('No special skills needed');
  else reasons.push(`Needs ${required.join(' or ')}, which is not on your profile`);
  if (availability === null) reasons.push('Add your free hours to improve this match');
  else if (availability >= 0.99) reasons.push('Fits your weekly availability');
  else if (availability > 0) reasons.push('Partly fits your availability');
  else reasons.push('Outside your usual free hours');
  if (opp.mode === 'Online') reasons.push('Online, no travel needed');
  else if (volunteer.city === opp.city) reasons.push(`In your city (${opp.city})`);
  if (interests.includes(opp.cause)) reasons.push(`Matches your interest in ${opp.cause}`);
  if (opp.urgent && !full) reasons.push(`Urgent: ${opp.capacity - opp.confirmedCount} place${opp.capacity - opp.confirmedCount === 1 ? '' : 's'} left`);
  if (full) reasons.push('Full: you would join the waitlist');
  if (opp.organizationVerified) reasons.push('Verified NGO');

  return { score: Math.round(total * 1000) / 10, parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v * 100) / 100])), reasons, waitlist: full };
}

/*
 * volunteer: { city, skills, interests, availability[] }
 * context:   { now, busy: [{startsAt, durationHours}], joinedIds: Set }
 */
export function rankOpportunities(volunteer, opportunities, { now = new Date(), busy = [], joinedIds = new Set() } = {}) {
  return opportunities
    .filter((o) => o.status === 'open' && new Date(o.startsAt) > now && !joinedIds.has(o.id))
    .filter((o) => !busy.some((b) => overlaps(o.startsAt, endOf(o.startsAt, o.durationHours), b.startsAt, endOf(b.startsAt, b.durationHours))))
    .map((o) => ({ opportunity: o, ...scoreOpportunity(volunteer, o) }))
    .sort((a, b) => b.score - a.score || new Date(a.opportunity.startsAt) - new Date(b.opportunity.startsAt));
}
