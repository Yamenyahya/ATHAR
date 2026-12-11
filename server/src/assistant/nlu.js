/*
 * Natural-language understanding for the ATHAR assistant. It runs inside the API, with no external AI service:
 *   1. normalise the text (case, punctuation, Arabic letter variants and diacritics),
 *   2. find entities by phrase matching, with a typo-tolerant comparison for longer words,
 *   3. read dates and times (today, tomorrow, this weekend, next week, "after 5pm", "10 to 2"),
 *   4. score every intent from weighted phrases.
 * The agent (agent.js) then combines the result with the conversation state and the user's role.
 */
import {
  CAUSE_WORDS, CITY_WORDS, DAY_WORDS, INTENT_PHRASES, MODE_WORDS, NO_WORDS, ORDINAL_WORDS, SKILL_WORDS,
  TIME_WINDOWS, TRANSPORT_WORDS, URGENT_WORDS, WEEKDAY_WORDS, WEEKEND_WORDS, YES_WORDS,
} from './lexicon.js';
import { TIME_ZONE } from '../constants.js';

const DIACRITICS = /[ً-ْـٰ]/g;

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{N}#:'\s-]/gu, ' ')
    .replace(/(\p{L})-(\p{L})/gu, '$1-$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/* Arabic words often carry the prefixes و (and), ب (with), ال (the): also try the word without them. */
function variants(token) {
  const out = new Set([token]);
  if (/^[؀-ۿ]/.test(token)) {
    let t = token;
    if (t.length > 3 && (t.startsWith('و') || t.startsWith('ب'))) { t = t.slice(1); out.add(t); }
    if (t.length > 4 && t.startsWith('ال')) out.add(t.slice(2));
    if (t.length > 3 && !t.startsWith('ال')) out.add(`ال${t}`);
    if (t.length > 3 && t.endsWith('ه')) out.add(t.slice(0, -1)); // feminine ending: عاجله -> عاجل
  }
  return [...out];
}

/* Damerau-Levenshtein distance with an early exit, for short words. */
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

const allowedTypos = (len) => (len >= 8 ? 2 : len >= 5 ? 1 : 0);

/*
 * Does `phrase` occur in the normalised text? Exact multi-word phrases, or a single word with a small typo
 * (same first letter, words of 5+ letters only, so "beach" never turns into "teach").
 */
function phraseIn(phrase, text, tokens, { fuzzy = true, maxTypos = 2 } = {}) {
  const p = normalize(phrase);
  if (!p) return false;
  if (p.includes(' ')) return ` ${text} `.includes(` ${p} `);
  for (const tok of tokens) {
    for (const v of variants(tok)) {
      if (v === p) return true;
      if (fuzzy) {
        const k = Math.min(maxTypos, allowedTypos(p.length));
        if (k && v.length >= 5 && v[0] === p[0] && editDistance(v, p, k) <= k) return true;
      }
    }
  }
  return false;
}

function matchDictionary(dict, text, tokens, opts) {
  const found = [];
  for (const [value, words] of Object.entries(dict)) {
    const hit = words.find((w) => phraseIn(w, text, tokens, opts));
    if (hit) found.push({ value, word: hit });
  }
  return found;
}

/* Local calendar parts in Cairo. */
function cairoDate(d) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t).value;
  const weekday = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[get('weekday')];
  return { y: Number(get('year')), m: Number(get('month')), d: Number(get('day')), weekday };
}
/* Start of a Cairo calendar day `offset` days from `now`, as an ISO instant (Cairo is UTC+2, no DST). */
function cairoDayStart(now, offset) {
  const { y, m, d } = cairoDate(now);
  return new Date(Date.UTC(y, m - 1, d + offset, 0, 0, 0) - 2 * 3600_000);
}

function parseDateRange(text, now) {
  const has = (...ws) => ws.some((w) => ` ${text} `.includes(` ${normalize(w)} `));
  const range = (fromOff, toOff, label) => ({ from: cairoDayStart(now, fromOff).toISOString(), to: cairoDayStart(now, toOff).toISOString(), label });
  const today = cairoDate(now).weekday;
  if (has('today', 'tonight', 'النهارده', 'انهارده', 'النهاردة')) return range(0, 1, 'today');
  if (has('tomorrow', 'tmrw', 'بكره', 'بكرة', 'بكرا')) return range(1, 2, 'tomorrow');
  if (has('day after tomorrow', 'بعد بكره')) return range(2, 3, 'the day after tomorrow');
  if (has('this weekend', 'the weekend', 'الويك اند ده', 'الاجازه دي')) {
    const toFri = (5 - today + 7) % 7;
    const start = today === 6 ? 0 : toFri; // on Saturday, "this weekend" is today
    return range(start, today === 6 ? 1 : toFri + 2, 'this weekend');
  }
  if (has('next weekend')) { const toFri = ((5 - today + 7) % 7) + 7; return range(toFri, toFri + 2, 'next weekend'); }
  if (has('next week', 'الاسبوع الجاي', 'الاسبوع اللي جاي')) return range(7, 14, 'next week');
  if (has('this week', 'الاسبوع ده', 'الاسبوع دا')) return range(0, 7, 'this week');
  if (has('this month', 'الشهر ده')) return range(0, 31, 'this month');
  if (has('soon', 'quickly', 'قريب')) return range(0, 7, 'in the next 7 days');
  return null;
}

/* "after 5pm", "before noon", "from 10 to 2", "10am-2pm", "between 9 and 1", "at 6". */
function parseExplicitHours(text) {
  const hour = (n, ap) => {
    let h = Number(n) % 24;
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return h;
  };
  let m = text.match(/\b(?:from|between)?\s*(\d{1,2})(?::\d{2})?\s*(am|pm)?\s*(?:-|to|and|till|until)\s*(\d{1,2})(?::\d{2})?\s*(am|pm)?\b/);
  if (m && (m[1] !== m[3])) {
    const ap2 = m[4] || null; const ap1 = m[2] || (ap2 && Number(m[1]) <= Number(m[3]) ? ap2 : null);
    let s = hour(m[1], ap1); let e = hour(m[3], ap2);
    if (!ap1 && !ap2 && e <= s) e += 12; // "10 to 2" means 10:00 to 14:00
    if (!ap1 && !ap2 && s < 7) { s += 12; e += 12; } // "5 to 8" means evening
    if (e > s && e <= 24) return [s, e];
  }
  m = text.match(/\bafter\s+(\d{1,2})(?::\d{2})?\s*(am|pm)?\b/);
  if (m) { let s = hour(m[1], m[2]); if (!m[2] && s < 7) s += 12; return [s, 24]; }
  m = text.match(/\bbefore\s+(\d{1,2})(?::\d{2})?\s*(am|pm)?\b/);
  if (m) { let e = hour(m[1], m[2]); if (!m[2] && e < 7) e += 12; return [0, e]; }
  if (/\bbefore noon\b/.test(text)) return [0, 12];
  if (/\bafter noon\b/.test(text)) return [12, 24];
  return null;
}

/* Words that would otherwise be read as a city, day or time inside greetings and common phrases. */
const GREETING_TIME = /^(good (morning|afternoon|evening)|صباح الخير|مساء الخير)\b/;

/*
 * parse(text, { now }) -> { text, intents: {name: score}, entities }
 * entities: cities, causes, skills, days, dateRange, timeWindow, mode, urgent, transport, yes, no, ordinal
 */
export function parse(rawText, { now = new Date() } = {}) {
  const text = normalize(rawText);
  const tokens = text.split(' ').filter(Boolean);
  const greetingOnly = GREETING_TIME.test(text) && tokens.length <= 4;
  const scan = greetingOnly ? '' : text;
  const scanTokens = greetingOnly ? [] : tokens;

  const entities = {
    cities: matchDictionary(CITY_WORDS, scan, scanTokens).map((x) => x.value),
    causes: matchDictionary(CAUSE_WORDS, scan, scanTokens).map((x) => x.value),
    skills: matchDictionary(SKILL_WORDS, scan, scanTokens).map((x) => x.value),
    days: [],
    dateRange: greetingOnly ? null : parseDateRange(text, now),
    timeWindow: null,
    timeLabel: null,
    mode: null,
    urgent: URGENT_WORDS.some((w) => phraseIn(w, scan, scanTokens, { fuzzy: false })),
    transport: null,
    yes: false,
    no: false,
    ordinal: null,
  };

  /* Days: exact words only (no typos: "sat", "wed" and "sun" are short). */
  for (const [day, words] of Object.entries(DAY_WORDS)) if (words.some((w) => phraseIn(w, scan, scanTokens, { fuzzy: w.length >= 6, maxTypos: 1 }))) entities.days.push(Number(day));
  if (!entities.dateRange || !/weekend/.test(entities.dateRange.label)) {
    if (WEEKEND_WORDS.some((w) => phraseIn(w, scan, scanTokens, { fuzzy: false }))) entities.days.push(5, 6);
  }
  if (WEEKDAY_WORDS.some((w) => phraseIn(w, scan, scanTokens, { fuzzy: false }))) entities.days.push(0, 1, 2, 3, 4);
  entities.days = [...new Set(entities.days)].sort();

  const explicit = greetingOnly ? null : parseExplicitHours(text);
  if (explicit) { entities.timeWindow = explicit; entities.timeLabel = `${explicit[0]}:00–${explicit[1]}:00`; }
  else {
    for (const [label, def] of Object.entries(TIME_WINDOWS)) {
      if (def.words.some((w) => phraseIn(w, scan, scanTokens, { fuzzy: false }))) { entities.timeWindow = def.hours; entities.timeLabel = label; break; }
    }
  }

  for (const [mode, words] of Object.entries(MODE_WORDS)) if (words.some((w) => phraseIn(w, text, tokens, { maxTypos: 1 }))) { entities.mode = mode; break; }
  for (const [mode, words] of Object.entries(TRANSPORT_WORDS)) if (words.some((w) => phraseIn(w, text, tokens, { fuzzy: false }))) { entities.transport = mode; break; }

  const exact = (w) => phraseIn(w, text, tokens, { fuzzy: false });
  entities.yes = YES_WORDS.some(exact);
  entities.no = NO_WORDS.some(exact);
  if (entities.yes && entities.no) { // "no, yes" or "ok no": trust the first word
    const first = tokens[0];
    entities.yes = YES_WORDS.map(normalize).includes(first);
    entities.no = !entities.yes;
  }

  /* "this weekend" or "this morning" is a date, not a pointer to a listed activity. */
  const ordText = text.replace(/\b(this|that|next|last) (week|weekend|month|morning|afternoon|evening|time|year)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const ordTokens = ordText.split(' ').filter(Boolean);
  for (const key of ['1', '2', '3', 'last', 'this']) {
    if (ORDINAL_WORDS[key].some((w) => phraseIn(w, ordText, ordTokens, { fuzzy: false }))) { entities.ordinal = key; break; }
  }
  if (!entities.ordinal) {
    const bare = text.match(/^(?:join|book|cancel|show|open|details|number|option|#)?\s*#?([1-5])$/);
    if (bare) entities.ordinal = bare[1];
  }

  const intents = {};
  for (const [intent, phrases] of Object.entries(INTENT_PHRASES)) {
    let score = 0;
    for (const [p, w] of phrases) if (phraseIn(p, text, tokens, { fuzzy: p.length >= 6 && !p.includes(' ') })) score += w;
    if (score) intents[intent] = score;
  }
  if (greetingOnly) intents.greet = (intents.greet || 0) + 2;

  return { text, intents, entities };
}

/* True when the message carries something to search with. */
export const hasSearchEntities = (e) =>
  e.cities.length > 0 || e.causes.length > 0 || e.skills.length > 0 || e.days.length > 0 || Boolean(e.dateRange) || Boolean(e.timeWindow) || Boolean(e.mode) || e.urgent;
