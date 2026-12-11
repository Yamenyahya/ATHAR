import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { CAUSES, CITIES, MODES, SKILLS, TRANSPORT } from '../constants.js';
import { config } from '../config.js';
import { optionalAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { respond } from '../assistant/agent.js';

/*
 * The conversation state lives in the browser and is sent back with each message, so the server stays stateless.
 * It is untrusted: this schema only accepts preferences from fixed lists, ids as UUIDs and short titles, and the
 * agent re-checks the user, the role and the database before every action.
 */
const hours = z.tuple([z.number().int().min(0).max(23), z.number().int().min(1).max(24)]).refine(([s, e]) => e > s);
const prefs = z.object({
  cities: z.array(z.enum(CITIES)).max(4).default([]),
  causes: z.array(z.enum(CAUSES)).max(5).default([]),
  skills: z.array(z.enum(SKILLS)).max(5).default([]),
  days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  timeWindow: hours.nullable().default(null),
  timeLabel: z.string().max(20).nullable().default(null),
  dateRange: z.object({ from: z.iso.datetime(), to: z.iso.datetime(), label: z.string().max(40) }).nullable().default(null),
  mode: z.enum(MODES).nullable().default(null),
  urgent: z.boolean().default(false),
});
const shown = z.object({ id: z.uuid(), title: z.string().max(120), registrationId: z.uuid().optional() });
const pending = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join'), opportunityId: z.uuid(), title: z.string().max(120), transport: z.enum(TRANSPORT).nullable().optional() }),
  z.object({ type: z.literal('cancel'), registrationId: z.uuid(), title: z.string().max(120) }),
  z.object({
    type: z.literal('save_prefs'),
    changes: z.object({
      city: z.enum(CITIES).optional(),
      skills: z.array(z.enum(SKILLS)).max(5).optional(),
      interests: z.array(z.enum(CAUSES)).max(5).optional(),
      availability: z.object({ days: z.array(z.number().int().min(0).max(6)).min(1).max(7), window: hours }).optional(),
    }).strict(),
  }),
]);
const context = z.object({
  prefs: prefs.default(prefs.parse({})),
  lastResults: z.array(shown).max(5).default([]),
  lastKind: z.enum(['opportunities', 'registrations', 'forecast']).nullable().default(null),
  focusId: z.uuid().nullable().default(null),
  page: z.number().int().min(0).max(50).default(0),
  pending: pending.nullable().default(null),
});
/* Buttons on the cards send the id of the item they belong to. */
const action = z.object({ type: z.enum(['join', 'details', 'cancel']), id: z.uuid() }).strict();
const body = z.object({
  message: z.string().trim().min(1, 'Type a message.').max(500, 'Please keep messages under 500 characters.'),
  context: context.optional(),
  action: action.optional(),
}).strict();

export default function assistantRouter(pool) {
  const router = Router();
  const limiter = config.rateLimitEnabled
    ? rateLimit({ windowMs: 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'You are sending messages very quickly. Please wait a moment.' } } })
    : (_req, _res, next) => next();

  router.post('/message', limiter, optionalAuth(pool), validate({ body }), async (req, res) => {
    const result = await respond({ pool, user: req.user, text: req.valid.body.message, context: req.valid.body.context, action: req.valid.body.action ?? null });
    res.json({
      reply: result.reply,
      context: result.context,
      changed: result.changed,
      understood: result.understood,
      intent: result.intent,
      user: req.user ? { role: req.user.role } : null,
    });
  });

  return router;
}
