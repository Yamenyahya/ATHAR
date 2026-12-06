import { withTransaction } from '../db/pool.js';
import { conflict, forbidden, notFound } from '../utils/errors.js';
import { OPPORTUNITY_SELECT, toOpportunity } from './queries.js';
import { promoteFromWaitlist } from './registrationService.js';

export async function getOpportunityById(db, id) {
  const { rows } = await db.query(`${OPPORTUNITY_SELECT} WHERE o.id = $1`, [id]);
  return rows[0] ? toOpportunity(rows[0]) : null;
}

/* Loads an activity and checks the signed-in NGO user owns it. Throws 404 / 403 otherwise. */
export async function loadOwned(db, id, userId, { lock = false } = {}) {
  const { rows } = await db.query(
    `SELECT o.*, org.owner_id FROM opportunities o JOIN organizations org ON org.id = o.organization_id WHERE o.id = $1 ${lock ? 'FOR UPDATE OF o' : ''}`,
    [id],
  );
  if (!rows[0]) throw notFound('We could not find that activity.');
  if (rows[0].owner_id !== userId) throw forbidden('You can only manage activities that belong to your organisation.');
  return rows[0];
}

const COLUMNS = {
  title: 'title', description: 'description', cause: 'cause', city: 'city', mode: 'mode', venue: 'venue',
  startsAt: 'starts_at', durationHours: 'duration_hours', capacity: 'capacity',
  requiredSkills: 'required_skills', urgent: 'urgent', smartFill: 'smart_fill',
};

export function updateOpportunity(pool, { id, userId, changes }) {
  return withTransaction(pool, async (db) => {
    const current = await loadOwned(db, id, userId, { lock: true });
    const counts = await db.query(
      `SELECT count(*) FILTER (WHERE status IN ('confirmed','attended'))::int AS confirmed FROM registrations WHERE opportunity_id = $1`,
      [id],
    );
    const confirmed = counts.rows[0].confirmed;

    if (current.status !== 'open') throw conflict('This activity is closed (cancelled or completed) and can no longer be changed.', 'ACTIVITY_CLOSED');
    if (changes.status === 'completed' && new Date(current.starts_at) > new Date()) {
      throw conflict('An activity can only be marked as completed after it has started.', 'NOT_STARTED');
    }
    if (changes.capacity !== undefined && changes.capacity < confirmed) {
      throw conflict(`Capacity cannot be lower than the ${confirmed} volunteers already confirmed.`, 'CAPACITY_BELOW_CONFIRMED');
    }
    if ((changes.startsAt !== undefined || changes.durationHours !== undefined) && confirmed > 0) {
      throw conflict('The time cannot change after volunteers have been confirmed. Cancel the activity and post a new one instead.', 'TIME_LOCKED');
    }

    const sets = [];
    const values = [];
    for (const [key, column] of Object.entries(COLUMNS)) {
      if (changes[key] !== undefined) {
        values.push(changes[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (changes.status !== undefined) {
      values.push(changes.status);
      sets.push(`status = $${values.length}`);
    }
    if (sets.length === 0) return getOpportunityById(db, id);
    values.push(id);
    await db.query(`UPDATE opportunities SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length}`, values);

    if (changes.status === 'cancelled') {
      const { rows } = await db.query(
        `UPDATE registrations SET status = 'cancelled', updated_at = now()
          WHERE opportunity_id = $1 AND status IN ('confirmed', 'waitlisted') RETURNING id`,
        [id],
      );
      for (const r of rows) {
        await db.query('INSERT INTO registration_events (registration_id, event, detail) VALUES ($1, $2, $3)', [r.id, 'cancelled', JSON.stringify({ by: 'organisation', reason: 'activity_cancelled' })]);
      }
    } else if (changes.capacity !== undefined || changes.smartFill !== undefined) {
      const { rows } = await db.query('SELECT * FROM opportunities WHERE id = $1', [id]);
      await promoteFromWaitlist(db, rows[0], 'capacity_or_policy_changed');
    }
    return getOpportunityById(db, id);
  });
}

export function deleteOpportunity(pool, { id, userId }) {
  return withTransaction(pool, async (db) => {
    await loadOwned(db, id, userId, { lock: true });
    const live = await db.query(`SELECT count(*)::int AS n FROM registrations WHERE opportunity_id = $1 AND status IN ('confirmed','waitlisted','attended','no_show')`, [id]);
    if (live.rows[0].n > 0) {
      throw conflict('This activity has volunteer registrations. Cancel it instead of deleting it so volunteers are told.', 'HAS_REGISTRATIONS');
    }
    await db.query('DELETE FROM opportunities WHERE id = $1', [id]);
  });
}
