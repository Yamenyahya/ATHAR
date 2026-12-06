import bcrypt from 'bcrypt';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { withTransaction } from '../db/pool.js';
import { COOKIE_NAME, cookieOptions, requireAuth, signToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { toUser } from '../services/queries.js';
import { AppError, conflict, unauthorized } from '../utils/errors.js';
import { CITIES } from '../constants.js';

export const emailSchema = z.email('Enter a valid email address.').max(200).transform((v) => v.trim().toLowerCase());
export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Use at most 72 characters.')
  .regex(/[A-Za-z]/, 'Include at least one letter.')
  .regex(/\d/, 'Include at least one number.');

const registerBody = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    fullName: z.string().trim().min(3, 'Enter at least 3 characters.').max(100),
    role: z.enum(['volunteer', 'ngo']),
    organizationName: z.string().trim().min(3).max(100).optional(),
    city: z.enum(CITIES).optional(),
  })
  .refine((d) => d.role !== 'ngo' || d.organizationName, { path: ['organizationName'], message: 'NGO accounts need an organisation name.' });

const loginBody = z.object({ email: emailSchema, password: z.string().min(1).max(72) });

/* Compared against when the email is unknown, so response time does not reveal which emails exist. */
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 4);

export default function authRouter(pool) {
  const router = Router();
  const limiter = config.rateLimitEnabled
    ? rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait a few minutes.' } } })
    : (_req, _res, next) => next();

  /* Same user shape as GET /session, including the NGO's organisation, so the app needs no reload after login. */
  const sendSession = async (res, user, status = 200) => {
    const org = user.role === 'ngo' ? (await pool.query('SELECT id, name, verified FROM organizations WHERE owner_id = $1', [user.id])).rows[0] : undefined;
    res.cookie(COOKIE_NAME, signToken(user), cookieOptions());
    res.status(status).json({ user: toUser(user, user.role === 'ngo' ? { organization: org ?? null } : undefined) });
  };

  router.post('/register', limiter, validate({ body: registerBody }), async (req, res) => {
    const { email, password, fullName, role, organizationName, city } = req.valid.body;
    const hash = await bcrypt.hash(password, config.bcryptCost);
    try {
      const user = await withTransaction(pool, async (db) => {
        const { rows } = await db.query(
          `INSERT INTO users (email, password_hash, full_name, role, city) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [email, hash, fullName, role, city ?? null],
        );
        if (role === 'ngo') {
          await db.query(`INSERT INTO organizations (owner_id, name, contact_email, city) VALUES ($1, $2, $3, $4)`, [rows[0].id, organizationName, email, city ?? null]);
        }
        return rows[0];
      });
      await sendSession(res, user, 201);
    } catch (err) {
      if (err.code === '23505' && err.constraint === 'users_email_lower_idx') throw conflict('An account with this email already exists.', 'EMAIL_TAKEN');
      if (err.code === '23505' && err.constraint === 'organizations_name_lower_idx') throw conflict('An organisation with this name already exists.', 'ORG_NAME_TAKEN');
      throw err;
    }
  });

  router.post('/login', limiter, validate({ body: loginBody }), async (req, res) => {
    const { email, password } = req.valid.body;
    const { rows } = await pool.query('SELECT * FROM users WHERE lower(email) = $1', [email]);
    const user = rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
    await sendSession(res, user);
  });

  /* Logout bumps token_version, so the old token stops working everywhere, not just in this browser. */
  router.post('/logout', requireAuth(pool), async (req, res) => {
    await pool.query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [req.user.id]);
    res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
    res.status(204).end();
  });

  const sendCurrentUser = async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const org = await pool.query('SELECT id, name, verified FROM organizations WHERE owner_id = $1', [req.user.id]);
    if (!rows[0]) throw unauthorized();
    res.json({ user: toUser(rows[0], { organization: org.rows[0] ?? null }) });
  };

  router.get('/me', requireAuth(pool), sendCurrentUser);

  /* Same as /me but answers 200 with { user: null } when nobody is logged in, so the app can start quietly. */
  router.get('/session', (req, res, next) => requireAuth(pool)(req, res, (err) => (err ? res.json({ user: null }) : next())), sendCurrentUser);

  return router;
}
