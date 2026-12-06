import { Router } from 'express';
import { z } from 'zod';
import { TRANSPORT } from '../constants.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { OPPORTUNITY_SELECT, toOpportunity } from '../services/queries.js';
import { cancelRegistration, recordAttendance } from '../services/registrationService.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';

const idParams = z.object({ id: z.uuid() });

const patchBody = z.object({
  transport: z.enum(TRANSPORT).optional(),
  notes: z.string().trim().max(200).optional(),
  status: z.enum(['attended', 'no_show']).optional(),
}).strict().refine((b) => Object.keys(b).length > 0, 'Send at least one field to change.');

const toRegistration = (r) => ({
  id: r.id, status: r.status, code: r.code, transport: r.transport, notes: r.notes,
  opportunityId: r.opportunity_id, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(),
});

export default function registrationsRouter(pool) {
  const router = Router();
  router.use(requireAuth(pool));

  /* Volunteer: my registrations with the activity details and waitlist position. */
  router.get('/me', requireRole('volunteer'), async (req, res) => {
    const { rows } = await pool.query(
      `SELECT r.id AS reg_id, r.status AS reg_status, r.code, r.transport AS reg_transport, r.notes AS reg_notes, r.created_at AS reg_created,
              CASE WHEN r.status = 'waitlisted' THEN
                (SELECT count(*)::int FROM registrations w WHERE w.opportunity_id = r.opportunity_id AND w.status = 'waitlisted'
                    AND (w.created_at, w.id) <= (r.created_at, r.id)) END AS waitlist_position,
              x.*
         FROM registrations r JOIN (${OPPORTUNITY_SELECT}) x ON x.id = r.opportunity_id
        WHERE r.user_id = $1 AND r.status <> 'cancelled'
        ORDER BY x.starts_at`,
      [req.user.id],
    );
    res.json({
      data: rows.map((r) => ({
        id: r.reg_id, status: r.reg_status, code: r.code, transport: r.reg_transport, notes: r.reg_notes,
        waitlistPosition: r.waitlist_position, createdAt: r.reg_created.toISOString(),
        opportunity: toOpportunity(r),
      })),
    });
  });

  /* Volunteers edit their own notes/transport; the organisation records attendance. */
  router.patch('/:id', validate({ params: idParams, body: patchBody }), async (req, res) => {
    const body = req.valid.body;
    if (req.user.role === 'ngo') {
      if (!body.status || body.transport !== undefined || body.notes !== undefined) throw badRequest('Organisations can only record attendance (status: attended or no_show).');
      const reg = await recordAttendance(pool, { registrationId: req.valid.params.id, ngoUserId: req.user.id, status: body.status });
      return res.json({ registration: toRegistration(reg) });
    }
    if (req.user.role !== 'volunteer') throw forbidden();
    if (body.status !== undefined) throw forbidden('Only the organisation can record attendance.');
    const { rows } = await pool.query(
      `UPDATE registrations SET transport = COALESCE($3, transport), notes = COALESCE($4, notes), updated_at = now()
        WHERE id = $1 AND user_id = $2 AND status IN ('confirmed', 'waitlisted') RETURNING *`,
      [req.valid.params.id, req.user.id, body.transport ?? null, body.notes ?? null],
    );
    if (!rows[0]) {
      const exists = await pool.query('SELECT user_id, status FROM registrations WHERE id = $1', [req.valid.params.id]);
      if (!exists.rows[0]) throw notFound('We could not find that registration.');
      if (exists.rows[0].user_id !== req.user.id) throw forbidden('You can only change your own registrations.');
      throw conflict('Only confirmed or waitlisted registrations can be edited.', 'NOT_EDITABLE');
    }
    return res.json({ registration: toRegistration(rows[0]) });
  });

  router.delete('/:id', requireRole('volunteer'), validate({ params: idParams }), async (req, res) => {
    const { registration, promoted } = await cancelRegistration(pool, { registrationId: req.valid.params.id, actor: req.user });
    res.json({ registration: toRegistration(registration), promotedCount: promoted.length });
  });

  /* Audit trail of the automatic decisions made for one registration. */
  router.get('/:id/events', validate({ params: idParams }), async (req, res) => {
    const { rows } = await pool.query(
      `SELECT r.user_id, org.owner_id FROM registrations r JOIN opportunities o ON o.id = r.opportunity_id JOIN organizations org ON org.id = o.organization_id WHERE r.id = $1`,
      [req.valid.params.id],
    );
    if (!rows[0]) throw notFound('We could not find that registration.');
    if (![rows[0].user_id, rows[0].owner_id].includes(req.user.id)) throw forbidden('You cannot view this history.');
    const events = await pool.query('SELECT id, event, detail, created_at FROM registration_events WHERE registration_id = $1 ORDER BY id', [req.valid.params.id]);
    res.json({ data: events.rows.map((e) => ({ id: Number(e.id), event: e.event, detail: e.detail, createdAt: e.created_at.toISOString() })) });
  });

  return router;
}
