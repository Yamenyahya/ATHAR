/*
 * Registration workflow. Everything that changes who is confirmed runs inside ONE transaction that locks rows
 * in a fixed order, so competing requests cannot overbook an activity or double-book a volunteer.
 *
 * Lock order for a volunteer joining:   users row (the volunteer)  ->  opportunities row
 * Promotion after a cancellation holds the opportunities row and takes volunteer rows with SKIP LOCKED
 * (never waits), so the two paths can never deadlock.
 */
import { randomBytes } from 'node:crypto';
import { withTransaction } from '../db/pool.js';
import { conflict, forbidden, notFound } from '../utils/errors.js';
import { decideAcceptance } from './attendance.js';
import { confirmedReliabilities, findClash } from './queries.js';

const makeCode = () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alike characters
  const bytes = randomBytes(6);
  return `ATH-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
};

const logEvent = (db, registrationId, event, detail = {}) =>
  db.query('INSERT INTO registration_events (registration_id, event, detail) VALUES ($1, $2, $3)', [registrationId, event, JSON.stringify(detail)]);

export function joinActivity(pool, { userId, opportunityId, transport, notes }) {
  return withTransaction(pool, async (db) => {
    await db.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const { rows } = await db.query('SELECT * FROM opportunities WHERE id = $1 FOR UPDATE', [opportunityId]);
    const opp = rows[0];
    if (!opp) throw notFound('We could not find that activity.');
    if (opp.status !== 'open') throw conflict('This activity is not open for sign-ups.', 'ACTIVITY_CLOSED');
    if (new Date(opp.starts_at) <= new Date()) throw conflict('This activity has already started.', 'ACTIVITY_STARTED');

    const dup = await db.query(`SELECT 1 FROM registrations WHERE opportunity_id = $1 AND user_id = $2 AND status <> 'cancelled'`, [opportunityId, userId]);
    if (dup.rowCount) throw conflict('You are already signed up for this activity.', 'ALREADY_REGISTERED');

    const clash = await findClash(db, userId, opp.starts_at, opp.duration_hours, opp.id);
    if (clash) {
      throw conflict(`You are already confirmed for "${clash.title}" at the same time.`, 'TIME_CONFLICT', { conflictingOpportunityId: clash.id });
    }

    const probs = await confirmedReliabilities(db, opp.id);
    const decision = decideAcceptance({ capacity: opp.capacity, smartFill: opp.smart_fill, confirmedProbs: probs });
    const status = decision.accept ? 'confirmed' : 'waitlisted';

    const inserted = await db.query(
      `INSERT INTO registrations (opportunity_id, user_id, status, transport, notes, code)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [opportunityId, userId, status, transport ?? null, notes ?? null, makeCode()],
    );
    const registration = inserted.rows[0];
    await logEvent(db, registration.id, status === 'confirmed' ? 'confirmed' : 'waitlisted', { decision });
    return { registration, decision };
  });
}

/* Confirms waitlisted volunteers (oldest first) while the sign-up policy allows it. Must run inside a transaction
 * that already holds the opportunity row lock. */
export async function promoteFromWaitlist(db, opp, reason) {
  const promoted = [];
  for (let guard = 0; guard < opp.capacity * 2 + 5; guard += 1) {
    const probs = await confirmedReliabilities(db, opp.id);
    const decision = decideAcceptance({ capacity: opp.capacity, smartFill: opp.smart_fill, confirmedProbs: probs });
    if (!decision.accept) break;

    const { rows: waiting } = await db.query(
      `SELECT id, user_id FROM registrations WHERE opportunity_id = $1 AND status = 'waitlisted' ORDER BY created_at, id`,
      [opp.id],
    );
    let chosen = null;
    for (const candidate of waiting) {
      const locked = await db.query('SELECT id FROM users WHERE id = $1 FOR UPDATE SKIP LOCKED', [candidate.user_id]);
      if (locked.rowCount === 0) continue; // volunteer is busy in another request: try the next one
      const clash = await findClash(db, candidate.user_id, opp.starts_at, opp.duration_hours, opp.id);
      if (clash) {
        await logEvent(db, candidate.id, 'promotion_skipped', { reason: 'time_conflict', conflictingOpportunityId: clash.id });
        continue;
      }
      chosen = candidate;
      break;
    }
    if (!chosen) break;

    await db.query(`UPDATE registrations SET status = 'confirmed', updated_at = now() WHERE id = $1`, [chosen.id]);
    await logEvent(db, chosen.id, 'promoted', { reason, decision });
    promoted.push(chosen.id);
  }
  return promoted;
}

export function cancelRegistration(pool, { registrationId, actor }) {
  return withTransaction(pool, async (db) => {
    const first = await db.query('SELECT opportunity_id, user_id FROM registrations WHERE id = $1', [registrationId]);
    if (!first.rowCount) throw notFound('We could not find that registration.');
    if (first.rows[0].user_id !== actor.id) throw forbidden('You can only cancel your own registrations.');

    const { rows: oppRows } = await db.query('SELECT * FROM opportunities WHERE id = $1 FOR UPDATE', [first.rows[0].opportunity_id]);
    const { rows } = await db.query('SELECT * FROM registrations WHERE id = $1 FOR UPDATE', [registrationId]);
    const reg = rows[0];
    if (reg.status === 'cancelled') return { registration: reg, promoted: [] };
    if (['attended', 'no_show'].includes(reg.status)) throw conflict('Attendance was already recorded, so this cannot be cancelled.', 'ATTENDANCE_RECORDED');

    const updated = await db.query(`UPDATE registrations SET status = 'cancelled', updated_at = now() WHERE id = $1 RETURNING *`, [registrationId]);
    await logEvent(db, registrationId, 'cancelled', { by: 'volunteer', previousStatus: reg.status });
    const promoted = reg.status === 'confirmed' ? await promoteFromWaitlist(db, oppRows[0], 'spot_freed_by_cancellation') : [];
    return { registration: updated.rows[0], promoted };
  });
}

/* NGO owner records whether a confirmed volunteer turned up. Feeds the reliability model. */
export function recordAttendance(pool, { registrationId, ngoUserId, status }) {
  return withTransaction(pool, async (db) => {
    const { rows } = await db.query(
      `SELECT r.*, o.starts_at, org.owner_id
         FROM registrations r JOIN opportunities o ON o.id = r.opportunity_id JOIN organizations org ON org.id = o.organization_id
        WHERE r.id = $1 FOR UPDATE OF r`,
      [registrationId],
    );
    const reg = rows[0];
    if (!reg) throw notFound('We could not find that registration.');
    if (reg.owner_id !== ngoUserId) throw forbidden('Only the organisation running this activity can record attendance.');
    if (new Date(reg.starts_at) > new Date()) throw conflict('Attendance can only be recorded after the activity has started.', 'TOO_EARLY');
    if (!['confirmed', 'attended', 'no_show'].includes(reg.status)) throw conflict('Only confirmed volunteers can be marked.', 'NOT_CONFIRMED');
    const updated = await db.query(`UPDATE registrations SET status = $2, updated_at = now() WHERE id = $1 RETURNING *`, [registrationId, status]);
    await logEvent(db, registrationId, status, { by: 'organisation' });
    return updated.rows[0];
  });
}
