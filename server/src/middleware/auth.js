import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export const COOKIE_NAME = 'athar_token';

export function signToken(user) {
  return jwt.sign({ role: user.role, tv: user.token_version }, config.jwtSecret, {
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresInSeconds,
  });
}

export const cookieOptions = () => ({
  httpOnly: true, // not readable by JavaScript, which limits the damage of an XSS bug
  secure: config.cookieSecure,
  sameSite: config.cookieSameSite,
  maxAge: config.jwtExpiresInSeconds * 1000,
  path: '/',
});

/* Accepts the httpOnly cookie (browser) or an Authorization: Bearer header (API tools such as Postman). */
function readToken(req) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return req.cookies?.[COOKIE_NAME];
}

export const requireAuth = (pool) => async (req, _res, next) => {
  const token = readToken(req);
  if (!token) return next(unauthorized());
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return next(unauthorized('Your session has expired. Please log in again.'));
  }
  const { rows } = await pool.query('SELECT id, email, full_name, role, token_version FROM users WHERE id = $1', [payload.sub]);
  const user = rows[0];
  /* token_version changes on logout, which instantly invalidates every older token. */
  if (!user || user.token_version !== payload.tv) return next(unauthorized('Your session has ended. Please log in again.'));
  req.user = { id: user.id, email: user.email, fullName: user.full_name, role: user.role };
  return next();
};

/* For endpoints that work for visitors too: sets req.user when a valid session exists, otherwise leaves it null.
 * A stale or invalid token is ignored rather than rejected, so a logged-out visitor can still use the endpoint. */
export const optionalAuth = (pool) => async (req, _res, next) => {
  req.user = null;
  const token = readToken(req);
  if (!token) return next();
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    const { rows } = await pool.query('SELECT id, email, full_name, role, token_version FROM users WHERE id = $1', [payload.sub]);
    const user = rows[0];
    if (user && user.token_version === payload.tv) req.user = { id: user.id, email: user.email, fullName: user.full_name, role: user.role };
  } catch {
    /* invalid or expired token: continue as a visitor */
  }
  return next();
};

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user.role) ? next() : next(forbidden(`This action is only available to: ${roles.join(', ')}.`));

/* Basic CSRF defence for cookie auth: browsers send Origin on cross-site writes; reject unexpected ones. */
export function originGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin && origin !== config.frontendOrigin) return next(forbidden('Requests from this origin are not allowed.'));
  return next();
}
