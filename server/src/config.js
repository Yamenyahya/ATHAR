import 'dotenv/config';

const env = process.env;

function required(name) {
  const value = env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}. Copy .env.example to .env and fill it in.`);
  return value;
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32 || jwtSecret.startsWith('CHANGE_ME')) {
  throw new Error('JWT_SECRET must be a random string of at least 32 characters (see .env.example).');
}

/* On Render (RENDER_EXTERNAL_URL) or Railway (RAILWAY_PUBLIC_DOMAIN) the host provides the public address; the app and the API share that origin. */
const frontendOrigin = env.FRONTEND_ORIGIN || env.RENDER_EXTERNAL_URL
  || (env.RAILWAY_PUBLIC_DOMAIN && `https://${env.RAILWAY_PUBLIC_DOMAIN}`) || required('FRONTEND_ORIGIN');
if (frontendOrigin === '*') throw new Error('FRONTEND_ORIGIN must be a single origin, not "*".');

export const config = {
  env: env.NODE_ENV || 'development',
  isProd: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  port: Number(env.PORT || 3001),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret,
  jwtExpiresInSeconds: Number(env.JWT_EXPIRES_IN_SECONDS || 7200),
  frontendOrigin,
  cookieSecure: env.COOKIE_SECURE === 'true',
  cookieSameSite: env.COOKIE_SAMESITE || 'lax',
  bcryptCost: Number(env.BCRYPT_COST || 12),
  rateLimitEnabled: env.NODE_ENV !== 'test',
  /* Optional: path to the built React app (client/dist). When set, the API also serves the website on the same origin. */
  clientDist: env.CLIENT_DIST || '',
  /* Number of reverse proxies in front of the app (1 on Render), so rate limiting sees the real client address. */
  trustProxy: Number(env.TRUST_PROXY || 0),
};
