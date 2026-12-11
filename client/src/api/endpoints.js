import { api } from './client.js';

const qs = (params) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== '' && v !== undefined && v !== false && v !== null) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const auth = {
  session: () => api('GET', '/auth/session'),
  login: (body) => api('POST', '/auth/login', body),
  register: (body) => api('POST', '/auth/register', body),
  logout: () => api('POST', '/auth/logout'),
};
export const profile = {
  get: () => api('GET', '/profile'),
  update: (body) => api('PATCH', '/profile', body),
};
export const opportunities = {
  list: (filters) => api('GET', `/opportunities${qs(filters)}`),
  mine: () => api('GET', '/opportunities/mine'),
  get: (id) => api('GET', `/opportunities/${id}`),
  create: (body) => api('POST', '/opportunities', body),
  update: (id, body) => api('PATCH', `/opportunities/${id}`, body),
  remove: (id) => api('DELETE', `/opportunities/${id}`),
  join: (id, body) => api('POST', `/opportunities/${id}/registrations`, body),
  roster: (id) => api('GET', `/opportunities/${id}/registrations`),
  fillPlan: (id) => api('GET', `/opportunities/${id}/fill-plan`),
};
export const registrations = {
  mine: () => api('GET', '/registrations/me'),
  cancel: (id) => api('DELETE', `/registrations/${id}`),
  update: (id, body) => api('PATCH', `/registrations/${id}`, body),
  events: (id) => api('GET', `/registrations/${id}/events`),
};
export const organizations = {
  me: () => api('GET', '/organizations/me'),
  update: (body) => api('PATCH', '/organizations/me', body),
  list: () => api('GET', '/organizations'),
  verify: (id, verified) => api('PATCH', `/organizations/${id}/verify`, { verified }),
};
export const recommendations = {
  list: (limit = 6) => api('GET', `/recommendations?limit=${limit}`),
};
export const assistant = {
  send: (message, context, action) => api('POST', '/assistant/message', { message, ...(context ? { context } : {}), ...(action ? { action } : {}) }),
};
