import { Router } from 'express';
import { z } from 'zod';
import { CITIES } from '../constants.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { conflict, notFound } from '../utils/errors.js';
import { emailSchema } from './auth.js';

const toOrg = (o) => ({ id: o.id, name: o.name, contactEmail: o.contact_email, city: o.city, verified: o.verified, verifiedAt: o.verified_at?.toISOString?.() ?? null });

export default function organizationsRouter(pool) {
  const router = Router();
  router.use(requireAuth(pool));

  router.get('/me', requireRole('ngo'), async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM organizations WHERE owner_id = $1', [req.user.id]);
    if (!rows[0]) throw notFound('Your account has no organisation yet.');
    res.json({ organization: toOrg(rows[0]) });
  });

  router.patch('/me', requireRole('ngo'),
    validate({ body: z.object({ name: z.string().trim().min(3).max(100).optional(), contactEmail: emailSchema.optional(), city: z.enum(CITIES).nullable().optional() }).strict() }),
    async (req, res) => {
      const b = req.valid.body;
      try {
        const { rows } = await pool.query(
          `UPDATE organizations SET name = COALESCE($2, name), contact_email = COALESCE($3, contact_email), city = CASE WHEN $4::boolean THEN $5 ELSE city END
            WHERE owner_id = $1 RETURNING *`,
          [req.user.id, b.name ?? null, b.contactEmail ?? null, b.city !== undefined, b.city ?? null],
        );
        if (!rows[0]) throw notFound('Your account has no organisation yet.');
        res.json({ organization: toOrg(rows[0]) });
      } catch (err) {
        if (err.code === '23505') throw conflict('An organisation with this name already exists.', 'ORG_NAME_TAKEN');
        throw err;
      }
    });

  /* Admin overview: every organisation with its owner and activity counts, unverified first. */
  router.get('/', requireRole('admin'), async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT org.*, u.full_name AS owner_name, u.email AS owner_email,
              count(o.id)::int AS activity_count,
              count(o.id) FILTER (WHERE o.status = 'open' AND o.starts_at > now())::int AS upcoming_count
         FROM organizations org
         JOIN users u ON u.id = org.owner_id
         LEFT JOIN opportunities o ON o.organization_id = org.id
        GROUP BY org.id, u.full_name, u.email
        ORDER BY org.verified ASC, lower(org.name) ASC`,
    );
    res.json({
      data: rows.map((r) => ({ ...toOrg(r), owner: { name: r.owner_name, email: r.owner_email }, activityCount: r.activity_count, upcomingCount: r.upcoming_count })),
    });
  });

  /* Verification is a manual admin decision (document check), never self-service. */
  router.patch('/:id/verify', requireRole('admin'),
    validate({ params: z.object({ id: z.uuid() }), body: z.object({ verified: z.boolean() }) }),
    async (req, res) => {
      const { rows } = await pool.query(
        `UPDATE organizations SET verified = $2, verified_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE id = $1 RETURNING *`,
        [req.valid.params.id, req.valid.body.verified],
      );
      if (!rows[0]) throw notFound('We could not find that organisation.');
      res.json({ organization: toOrg(rows[0]) });
    });

  return router;
}
