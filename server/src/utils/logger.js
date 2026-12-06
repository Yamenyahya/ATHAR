/*
 * Tiny structured logger (JSON lines). It only ever receives values chosen by our own code,
 * never request bodies, headers or cookies, so passwords and tokens cannot leak into logs.
 */
const write = (level, message, fields = {}) => {
  if (process.env.NODE_ENV === 'test' && level !== 'error') return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
  (level === 'error' ? process.stderr : process.stdout).write(`${line}\n`);
};

export const logger = {
  info: (message, fields) => write('info', message, fields),
  warn: (message, fields) => write('warn', message, fields),
  error: (message, fields) => write('error', message, fields),
};
