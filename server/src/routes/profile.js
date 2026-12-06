import { Router } from 'express';
import { z } from 'zod';
import { CAUSES, CITIES, SKILLS } from '../constants.js';
import { withTransaction } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { reliabilityMap, toUser } from '../services/queries.js';

const slot = z.object({ weekday: z.number().int().min(0).max(6), startHour: z.number().int().min(0).max(23), endHour: z.number().int().min(1).max(24) })
  .refine((s) => s.endHour > s.startHour, { message: 'End hour must be after start hour.', path: ['endHour'] });

const patchBody = z.object({
  fullName: z.string().trim().min(3).max(100).optional(),
  phone: z.string().trim().regex(/^(\+20|0020|0)?1[0125]\d{8}$/, 'Enter an Egyptian mobile number such as 010 1234 5678.').nullable().optional(),
  city: z.enum(CITIES).nullable().optional(),
  skills: z.array(z.enum(SKILLS)).max(10).optional(),
  interests: z.array(z.enum(CAUSES)).max(5).optional(),
  availability: z.array(slot).max(28).optional(),
}).strict();

async function loadProfile(db, userId) {
  const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
  const slots = await db.query('SELECT weekday, start_hour, end_hour FROM availability_slots WHERE user_id = $1 ORDER BY weekday, start_hour', [userId]);
  const rel = (await reliabilityMap(db, [userId])).get(userId);
  return toUser(rows[0], {
    availability: slots.rows.map((s) => ({ weekday: s.weekday, startHour: s.start_hour, endHour: s.end_hour })),
    reliability: { probability: Math.round(rel.p * 1000) / 1000, attended: rel.attended, noShow: rel.noShow },
  });
}

export default function profileRouter(pool) {
  const router = Router();
  router.use(requireAuth(pool), requireRole('volunteer'));

  router.get('/', async (req, res) => res.json({ profile: await loadProfile(pool, req.user.id) }));

  router.patch('/', validate({ body: patchBody }), async (req, res) => {
    const b = req.valid.body;
    await withTransaction(pool, async (db) => {
      const map = { fullName: 'full_name', phone: 'phone', city: 'city', skills: 'skills', interests: 'interests' };
      const sets = [];
      const values = [];
      for (const [key, column] of Object.entries(map)) {
        if (b[key] !== undefined) { values.push(b[key]); sets.push(`${column} = $${values.length}`); }
      }
      if (sets.length) {
        values.push(req.user.id);
        await db.query(`UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length}`, values);
      }
      if (b.availability) {
        await db.query('DELETE FROM availability_slots WHERE user_id = $1', [req.user.id]);
        for (const s of b.availability) {
          await db.query('INSERT INTO availability_slots (user_id, weekday, start_hour, end_hour) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [req.user.id, s.weekday, s.startHour, s.endHour]);
        }
      }
    });
    res.json({ profile: await loadProfile(pool, req.user.id) });
  });
  return router;
}
