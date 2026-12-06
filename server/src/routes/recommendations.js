import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { rankOpportunities, WEIGHTS } from '../services/matching.js';
import { OPPORTUNITY_SELECT, toOpportunity } from '../services/queries.js';

export default function recommendationsRouter(pool) {
  const router = Router();

  /* Advanced feature: personalised ranking with a plain-language explanation for every result. */
  router.get('/', requireAuth(pool), requireRole('volunteer'), validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(20).default(6) }) }), async (req, res) => {
    const { rows: users } = await pool.query('SELECT city, skills, interests FROM users WHERE id = $1', [req.user.id]);
    const slots = await pool.query('SELECT weekday, start_hour, end_hour FROM availability_slots WHERE user_id = $1', [req.user.id]);
    const mine = await pool.query(
      `SELECT r.opportunity_id, r.status, o.starts_at, o.duration_hours
         FROM registrations r JOIN opportunities o ON o.id = r.opportunity_id WHERE r.user_id = $1 AND r.status <> 'cancelled'`,
      [req.user.id],
    );
    const candidates = await pool.query(`${OPPORTUNITY_SELECT} WHERE o.status = 'open' AND o.starts_at > now() ORDER BY o.starts_at LIMIT 200`);

    const volunteer = {
      city: users[0].city, skills: users[0].skills, interests: users[0].interests,
      availability: slots.rows.map((s) => ({ weekday: s.weekday, start_hour: s.start_hour, end_hour: s.end_hour })),
    };
    const busy = mine.rows.filter((r) => ['confirmed', 'attended'].includes(r.status)).map((r) => ({ startsAt: r.starts_at, durationHours: r.duration_hours }));
    const joinedIds = new Set(mine.rows.map((r) => r.opportunity_id));

    const ranked = rankOpportunities(volunteer, candidates.rows.map(toOpportunity), { busy, joinedIds }).slice(0, req.valid.query.limit);
    res.json({
      method: 'match-score-v1',
      weights: WEIGHTS,
      profileComplete: volunteer.availability.length > 0 && volunteer.skills.length + volunteer.interests.length > 0 && Boolean(volunteer.city),
      data: ranked.map((r) => ({ score: r.score, parts: r.parts, reasons: r.reasons, waitlist: r.waitlist, opportunity: r.opportunity })),
    });
  });

  return router;
}
