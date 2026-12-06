import { Router } from 'express';
import { z } from 'zod';
import { CAUSES, CITIES, MODES, SKILLS, TRANSPORT } from '../constants.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { fillPlan } from '../services/attendance.js';
import { deleteOpportunity, getOpportunityById, loadOwned, updateOpportunity } from '../services/opportunityService.js';
import { OPPORTUNITY_SELECT, confirmedReliabilities, reliabilityMap, toOpportunity } from '../services/queries.js';
import { joinActivity } from '../services/registrationService.js';
import { badRequest, notFound } from '../utils/errors.js';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const idParams = z.object({ id: z.uuid() });

const createBody = z.object({
  title: z.string().trim().min(8, 'Use at least 8 characters.').max(120),
  description: z.string().trim().min(30, 'Use at least 30 characters.').max(1000),
  cause: z.enum(CAUSES),
  city: z.enum(CITIES),
  mode: z.enum(MODES).default('On-site'),
  venue: z.string().trim().min(5).max(200),
  startsAt: z.iso.datetime({ offset: true }).refine((v) => new Date(v) > new Date(), 'The start time must be in the future.'),
  durationHours: z.number().int().min(1).max(12),
  capacity: z.number().int().min(1).max(500),
  requiredSkills: z.array(z.enum(SKILLS)).max(5).default([]),
  urgent: z.boolean().default(false),
  smartFill: z.boolean().default(false),
}).strict();

/* Built field by field without defaults: with createBody.partial() the defaults (smartFill false, urgent false,
 * requiredSkills [], mode On-site) were filled in for fields the request left out, so any edit reset them. */
const updateBody = z.object({
  title: createBody.shape.title.optional(),
  description: createBody.shape.description.optional(),
  cause: z.enum(CAUSES).optional(),
  city: z.enum(CITIES).optional(),
  mode: z.enum(MODES).optional(),
  venue: createBody.shape.venue.optional(),
  startsAt: createBody.shape.startsAt.optional(),
  durationHours: createBody.shape.durationHours.optional(),
  capacity: createBody.shape.capacity.optional(),
  requiredSkills: z.array(z.enum(SKILLS)).max(5).optional(),
  urgent: z.boolean().optional(),
  smartFill: z.boolean().optional(),
  status: z.enum(['open', 'cancelled', 'completed']).optional(),
}).strict();

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  city: z.enum(CITIES).optional(),
  cause: z.enum(CAUSES).optional(),
  urgent: bool.optional(),
  skillBased: bool.optional(),
  includePast: bool.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const joinBody = z.object({
  transport: z.enum(TRANSPORT).optional(),
  notes: z.string().trim().max(200).optional(),
}).strict();

export default function opportunitiesRouter(pool) {
  const router = Router();
  const auth = requireAuth(pool);

  /* Public: browse open activities. Every filter value is a bound parameter (no string concatenation of input). */
  router.get('/', validate({ query: listQuery }), async (req, res) => {
    const f = req.valid.query;
    const values = [];
    const bind = (value) => { values.push(value); return `$${values.length}`; };
    const where = [`o.status = 'open'`];
    if (!f.includePast) where.push('o.starts_at > now()');
    if (f.city) where.push(`o.city = ${bind(f.city)}`);
    if (f.cause) where.push(`o.cause = ${bind(f.cause)}`);
    if (f.urgent) where.push('o.urgent = true');
    if (f.skillBased) where.push('cardinality(o.required_skills) > 0');
    if (f.q) {
      const p = bind(`%${f.q.replace(/[%_\\]/g, '\\$&')}%`);
      where.push(`(o.title ILIKE ${p} OR org.name ILIKE ${p} OR o.venue ILIKE ${p})`);
    }
    const whereSql = where.join(' AND ');
    const total = await pool.query(
      `SELECT count(*)::int AS n FROM opportunities o JOIN organizations org ON org.id = o.organization_id WHERE ${whereSql}`,
      values,
    );
    const { rows } = await pool.query(
      `${OPPORTUNITY_SELECT} WHERE ${whereSql} ORDER BY o.starts_at ASC LIMIT ${bind(f.limit)} OFFSET ${bind(f.offset)}`,
      values,
    );
    res.json({ data: rows.map(toOpportunity), meta: { total: total.rows[0].n, limit: f.limit, offset: f.offset } });
  });

  /* NGO: every activity of my organisation, any status. Declared before /:id. */
  router.get('/mine', auth, requireRole('ngo'), async (req, res) => {
    const { rows } = await pool.query(`${OPPORTUNITY_SELECT} WHERE org.owner_id = $1 ORDER BY o.starts_at DESC`, [req.user.id]);
    res.json({ data: rows.map(toOpportunity) });
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    const opp = await getOpportunityById(pool, req.valid.params.id);
    if (!opp) throw notFound('We could not find that activity.');
    res.json({ opportunity: opp });
  });

  router.post('/', auth, requireRole('ngo'), validate({ body: createBody }), async (req, res) => {
    const b = req.valid.body;
    const org = await pool.query('SELECT id FROM organizations WHERE owner_id = $1', [req.user.id]);
    if (!org.rows[0]) throw badRequest('Create your organisation before posting activities.');
    const { rows } = await pool.query(
      `INSERT INTO opportunities (organization_id, title, description, cause, city, mode, venue, starts_at, duration_hours, capacity, required_skills, urgent, smart_fill)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [org.rows[0].id, b.title, b.description, b.cause, b.city, b.mode, b.venue, b.startsAt, b.durationHours, b.capacity, b.requiredSkills, b.urgent, b.smartFill],
    );
    res.status(201).json({ opportunity: await getOpportunityById(pool, rows[0].id) });
  });

  router.patch('/:id', auth, requireRole('ngo'), validate({ params: idParams, body: updateBody }), async (req, res) => {
    const opportunity = await updateOpportunity(pool, { id: req.valid.params.id, userId: req.user.id, changes: req.valid.body });
    res.json({ opportunity });
  });

  router.delete('/:id', auth, requireRole('ngo'), validate({ params: idParams }), async (req, res) => {
    await deleteOpportunity(pool, { id: req.valid.params.id, userId: req.user.id });
    res.status(204).end();
  });

  /* Volunteer joins. The outcome (confirmed or waitlisted) comes from the Smart Fill policy. */
  router.post('/:id/registrations', auth, requireRole('volunteer'), validate({ params: idParams, body: joinBody }), async (req, res) => {
    const { registration, decision } = await joinActivity(pool, { userId: req.user.id, opportunityId: req.valid.params.id, ...req.valid.body });
    res.status(201).json({
      registration: { id: registration.id, status: registration.status, code: registration.code, opportunityId: registration.opportunity_id },
      decision,
    });
  });

  /* NGO roster with each volunteer's reliability estimate. */
  router.get('/:id/registrations', auth, requireRole('ngo'), validate({ params: idParams }), async (req, res) => {
    await loadOwned(pool, req.valid.params.id, req.user.id);
    const { rows } = await pool.query(
      `SELECT r.id, r.status, r.code, r.transport, r.notes, r.created_at, u.id AS user_id, u.full_name, u.phone
         FROM registrations r JOIN users u ON u.id = r.user_id
        WHERE r.opportunity_id = $1 AND r.status <> 'cancelled' ORDER BY r.created_at, r.id`,
      [req.valid.params.id],
    );
    const rel = await reliabilityMap(pool, rows.map((r) => r.user_id));
    res.json({
      data: rows.map((r) => ({
        id: r.id, status: r.status, code: r.code, transport: r.transport, notes: r.notes, createdAt: r.created_at.toISOString(),
        volunteer: { id: r.user_id, fullName: r.full_name, phone: r.phone },
        reliability: { probability: Math.round(rel.get(r.user_id).p * 1000) / 1000, attended: rel.get(r.user_id).attended, noShow: rel.get(r.user_id).noShow, sparse: rel.get(r.user_id).sparse },
      })),
    });
  });

  /* Advanced feature: probability forecast and advice for the NGO. */
  router.get('/:id/fill-plan', auth, requireRole('ngo'), validate({ params: idParams }), async (req, res) => {
    const opp = await loadOwned(pool, req.valid.params.id, req.user.id);
    const probs = await confirmedReliabilities(pool, opp.id);
    res.json({ plan: fillPlan({ capacity: opp.capacity, smartFill: opp.smart_fill, confirmedProbs: probs }) });
  });

  return router;
}
