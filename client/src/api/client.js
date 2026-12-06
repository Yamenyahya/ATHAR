/*
 * Thin wrapper around fetch for the ATHAR API.
 * - Sends the httpOnly session cookie (credentials: 'include'); the token is never visible to JavaScript.
 * - Turns every failure into an ApiError with status, code, message and field details.
 */
const BASE = import.meta.env.VITE_API_URL || '';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || 'Something went wrong. Please try again.');
    this.status = status;
    this.code = body?.error?.code || 'UNKNOWN';
    this.details = body?.error?.details || [];
  }
}

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: { code: 'NETWORK', message: 'We could not reach the server. Check your connection and try again.' } });
  }
  if (res.status === 204) return null;
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json);
  return json;
}

/* Turns server field errors into { fieldName: message } for forms. */
export const fieldErrors = (err) =>
  Object.fromEntries((err?.details || []).filter((d) => d.field).map((d) => [d.field, d.message]));
