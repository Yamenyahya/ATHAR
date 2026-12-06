/* Shared SQL (always parameterised) and row-to-JSON mappers. */
import { reliability } from './attendance.js';

export const OPPORTUNITY_SELECT = `
  SELECT o.id, o.title, o.description, o.cause, o.city, o.mode, o.venue, o.starts_at, o.duration_hours, o.capacity,
         o.required_skills, o.urgent, o.smart_fill, o.status, o.created_at, o.updated_at,
         org.id AS organization_id, org.name AS organization_name, org.verified AS organization_verified,
         COALESCE(c.confirmed, 0)::int AS confirmed_count, COALESCE(c.waitlisted, 0)::int AS waitlist_count
    FROM opportunities o
    JOIN organizations org ON org.id = o.organization_id
    LEFT JOIN LATERAL (
      SELECT count(*) FILTER (WHERE r.status IN ('confirmed', 'attended')) AS confirmed,
             count(*) FILTER (WHERE r.status = 'waitlisted') AS waitlisted
        FROM registrations r WHERE r.opportunity_id = o.id
    ) c ON true`;

export const toOpportunity = (r) => ({
  id: r.id,
  title: r.title,
  description: r.description,
  cause: r.cause,
  city: r.city,
  mode: r.mode,
  venue: r.venue,
  startsAt: r.starts_at.toISOString(),
  durationHours: r.duration_hours,
  capacity: r.capacity,
  requiredSkills: r.required_skills,
  urgent: r.urgent,
  smartFill: r.smart_fill,
  status: r.status,
  organization: { id: r.organization_id, name: r.organization_name, verified: r.organization_verified },
  confirmedCount: r.confirmed_count,
  waitlistCount: r.waitlist_count,
  spotsLeft: Math.max(r.capacity - r.confirmed_count, 0),
  organizationVerified: r.organization_verified,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

export const toUser = (u, extra = {}) => ({
  id: u.id,
  email: u.email,
  fullName: u.full_name,
  phone: u.phone,
  role: u.role,
  city: u.city,
  skills: u.skills,
  interests: u.interests,
  createdAt: u.created_at?.toISOString?.(),
  ...extra,
});

/* Attendance history -> reliability probability, for a list of user ids. Returns Map(userId -> {p, history}). */
export async function reliabilityMap(db, userIds) {
  const map = new Map();
  if (userIds.length === 0) return map;
  const { rows } = await db.query(
    `SELECT user_id,
            count(*) FILTER (WHERE status = 'attended')::int AS attended,
            count(*) FILTER (WHERE status = 'no_show')::int AS no_show
       FROM registrations WHERE user_id = ANY($1::uuid[]) GROUP BY user_id`,
    [userIds],
  );
  const history = new Map(rows.map((r) => [r.user_id, { attended: r.attended, noShow: r.no_show }]));
  for (const id of userIds) {
    const h = history.get(id) || { attended: 0, noShow: 0 };
    map.set(id, { p: reliability(h), attended: h.attended, noShow: h.no_show, sparse: h.attended + h.noShow < 3 });
  }
  return map;
}

export async function confirmedReliabilities(db, opportunityId) {
  const { rows } = await db.query(
    `SELECT user_id FROM registrations WHERE opportunity_id = $1 AND status IN ('confirmed', 'attended')`,
    [opportunityId],
  );
  const map = await reliabilityMap(db, rows.map((r) => r.user_id));
  return rows.map((r) => map.get(r.user_id).p);
}

/* Does this user already hold a confirmed activity overlapping [start, end)? Returns the clashing activity or undefined. */
export async function findClash(db, userId, startsAt, durationHours, ignoreOpportunityId) {
  const { rows } = await db.query(
    `SELECT o.id, o.title, o.starts_at
       FROM registrations r JOIN opportunities o ON o.id = r.opportunity_id
      WHERE r.user_id = $1 AND r.status IN ('confirmed', 'attended') AND o.status <> 'cancelled'
        AND o.id <> $4
        AND o.starts_at < ($2::timestamptz + make_interval(hours => $3::int))
        AND $2::timestamptz < (o.starts_at + make_interval(hours => o.duration_hours))
      LIMIT 1`,
    [userId, startsAt, durationHours, ignoreOpportunityId],
  );
  return rows[0];
}
