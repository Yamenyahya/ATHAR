/*
 * Offline evaluation of the assistant's language understanding (no database needed):  npm run eval:assistant
 *
 * 116 labelled messages: how people might really write to the assistant, including typos, missing punctuation,
 * Egyptian Arabic and mixed requests. Each message has the expected intent and, where relevant, the expected
 * city / cause / skill / days / time window / date / transport / ordinal.
 *
 * Compared with a keyword baseline: plain lower-case substring search over English keywords, no normalisation,
 * no typo tolerance, no Arabic, first keyword wins. This is what a "simple bot" would do.
 *
 * IMPORTANT LIMITATION: the messages were written by the project team, not collected from real users, and the
 * same team wrote the vocabulary. Treat the numbers as a regression check and an honest comparison with the
 * baseline on the same set, not as accuracy on real traffic.
 */
import { parse } from '../src/assistant/nlu.js';
import { chooseIntent } from '../src/assistant/intent.js';

const NOW = new Date('2026-12-12T10:00:00Z'); // Saturday 12:00 in Cairo

/* [message, intent, expected entities] */
const SET = [
  // ---- find, English
  ['find me something to do this weekend', 'find', { date: 'this weekend' }],
  ['teaching in giza on saturday morning', 'find', { cities: ['Giza'], skills: ['Teaching'], days: [6], time: [6, 12] }],
  ['any medical volunteering in cairo after 5pm', 'find', { cities: ['Cairo'], skills: ['Medical'], time: [17, 24] }],
  ['show me online activities', 'find', { mode: 'Online' }],
  ['i want to help with food in alexandria', 'find', { cities: ['Alexandria'], causes: ['Food'] }],
  ['environment stuff tomorrow', 'find', { causes: ['Environment'], date: 'tomorrow' }],
  ['urgent activities near me', 'find', { urgent: true }],
  ['anything for a photographer', 'find', { skills: ['Photography'] }],
  ['education opportunities next week', 'find', { causes: ['Education'], date: 'next week' }],
  ['i am free on fridays in the evening', 'find', { days: [5], time: [17, 23] }],
  ['recommend something in mansoura', 'find', { cities: ['Mansoura'] }],
  ['what about online', 'find', { mode: 'Online' }],
  ['how about Giza instead', 'find', { cities: ['Giza'] }],
  ['looking for tree planting', 'find', { causes: ['Environment'] }],
  ['show more', 'find', {}],
  ['beach cleanup from 10 to 2', 'find', { causes: ['Environment'], time: [10, 14] }],
  ['volunteer opportunities for doctors', 'find', { skills: ['Medical'] }],
  ['something remote i can do from home', 'find', { mode: 'Online' }],
  ['in person health activities in cairo', 'find', { causes: ['Health'], cities: ['Cairo'], mode: 'On-site' }],
  ['weekday evenings in nasr city', 'find', { cities: ['Cairo'], days: [0, 1, 2, 3, 4], time: [17, 23] }],
  ['helping orphans this month', 'find', { causes: ['Community'], date: 'this month' }],
  ['design work for charities', 'find', { skills: ['Graphic design'] }],
  ['before noon on sunday', 'find', { days: [0], time: [0, 12] }],
  ['tutoring kids in heliopolis', 'find', { cities: ['Cairo'], causes: ['Education'] }],
  ['anything today', 'find', { date: 'today' }],
  // ---- find, typos
  ['teching in alexandira', 'find', { cities: ['Alexandria'], skills: ['Teaching'] }],
  ['medicl camp in mansora', 'find', { cities: ['Mansoura'], causes: ['Health'] }],
  ['volunter oportunities on wensday', 'find', { days: [3] }],
  ['envirnment activites in giza', 'find', { cities: ['Giza'], causes: ['Environment'] }],
  ['photografy in cairo', 'find', { cities: ['Cairo'], skills: ['Photography'] }],
  ['acounting work onlne', 'find', { skills: ['Accounting'], mode: 'Online' }],
  ['comunity work on saturday', 'find', { causes: ['Community'], days: [6] }],
  ['educaton in alexandria tommorow', 'find', { causes: ['Education'], cities: ['Alexandria'] }],
  ['anythin in the mornings', 'find', { time: [6, 12] }],
  ['healthcare voluntering thursday', 'find', { causes: ['Health'], days: [4] }],
  // ---- find, Arabic
  ['عايز اتطوع في الجيزة', 'find', { cities: ['Giza'] }],
  ['فرص تطوع في اسكندرية يوم الجمعة', 'find', { cities: ['Alexandria'], days: [5] }],
  ['انا فاضي بكرة بالليل', 'find', { date: 'tomorrow', time: [17, 23] }],
  ['عايز حاجة اونلاين في التعليم', 'find', { mode: 'Online', causes: ['Education'] }],
  ['دور لي على نشاط في القاهرة الصبح', 'find', { cities: ['Cairo'], time: [6, 12] }],
  ['انشطة بيئة في المنصورة', 'find', { causes: ['Environment'], cities: ['Mansoura'] }],
  ['تطوع في مستشفى', 'find', { causes: ['Health'] }],
  ['حاجة عاجلة', 'find', { urgent: true }],
  ['تطوع الويك اند', 'find', { days: [5, 6] }],
  ['عايز اساعد في توزيع وجبات', 'find', { causes: ['Food'] }],
  // ---- join
  ['join the first one', 'join', { ordinal: '1' }],
  ['sign me up for the second', 'join', { ordinal: '2' }],
  ['book the last one', 'join', { ordinal: 'last' }],
  ["i'll take the third", 'join', { ordinal: '3' }],
  ['count me in', 'join', {}],
  ['register me for that one', 'join', { ordinal: 'this' }],
  ['join number 2', 'join', { ordinal: '2' }],
  ['sign me up, i will take the metro', 'join', { transport: 'public' }],
  ['enroll me in the tutoring one', 'join', {}],
  ['i want that one', 'join', { ordinal: 'this' }],
  ['sign me upp for the frist one', 'join', {}],
  ['سجلني في التاني', 'join', { ordinal: '2' }],
  ['احجزلي الاول', 'join', { ordinal: '1' }],
  ['اشترك في ده', 'join', { ordinal: 'this' }],
  // ---- my sign-ups
  ['what am i signed up for', 'my_signups', {}],
  ['show my activities', 'my_signups', {}],
  ['my bookings', 'my_signups', {}],
  ['am i confirmed?', 'my_signups', {}],
  ['what did i join', 'my_signups', {}],
  ['my schedule', 'my_signups', {}],
  ['حجوزاتي', 'my_signups', {}],
  // ---- cancel
  ['cancel the first one', 'cancel', { ordinal: '1' }],
  ["i can't make it to the food drive", 'cancel', { causes: ['Food'] }],
  ['withdraw from the tutoring', 'cancel', {}],
  ['remove me from that activity', 'cancel', { ordinal: 'this' }],
  ['cancel my booking', 'cancel', {}],
  ['الغي الحجز', 'cancel', {}],
  ['مش هقدر اروح', 'cancel', {}],
  // ---- why status
  ['why was i waitlisted', 'why_status', {}],
  ['why am i on the waitlist?', 'why_status', {}],
  ['why was i confirmed', 'why_status', {}],
  // ---- save preferences
  ['remember i live in giza', 'save_prefs', { cities: ['Giza'] }],
  ['save my preferences', 'save_prefs', {}],
  ["remember that i'm a nurse and i'm free on fridays", 'save_prefs', { skills: ['Medical'], days: [5] }],
  ['update my profile: i live in alexandria', 'save_prefs', { cities: ['Alexandria'] }],
  ['save these', 'save_prefs', {}],
  ['احفظ اني ساكن في المنصورة', 'save_prefs', { cities: ['Mansoura'] }],
  // ---- organisations
  ['how are my events doing', 'ngo_status', {}],
  ['will enough volunteers come?', 'ngo_status', {}],
  ['show me the forecast', 'ngo_status', {}],
  ['which activities need more volunteers', 'ngo_needs', {}],
  ['are we short of people anywhere', 'ngo_needs', {}],
  ['what is at risk', 'ngo_needs', {}],
  ['how do i post an activity', 'post_help', {}],
  ['create a new activity', 'post_help', {}],
  // ---- admin
  ['which organisations are waiting for verification', 'admin_pending', {}],
  ['unverified organizations', 'admin_pending', {}],
  // ---- small talk and help
  ['hi', 'greet', {}],
  ['hello there', 'greet', {}],
  ['good morning', 'greet', {}],
  ['السلام عليكم', 'greet', {}],
  ['thanks!', 'thanks', {}],
  ['thank you so much', 'thanks', {}],
  ['شكرا', 'thanks', {}],
  ['what can you do', 'help', {}],
  ['help', 'help', {}],
  ['are you a bot', 'about', {}],
  ['who are you', 'about', {}],
  ['how does smart fill work', 'smartfill', {}],
  ['how do you choose the matches', 'smartfill', {}],
  ['why this one?', 'explain', { ordinal: 'this' }],
  ['why the second', 'explain', { ordinal: '2' }],
  ['start over', 'reset', {}],
  ['new search', 'reset', {}],
  ['the second one', 'details', { ordinal: '2' }],
  ['3', 'details', { ordinal: '3' }],
  // ---- things the assistant should not pretend to understand
  ['what is the weather like', null, {}],
  ['tell me a joke', null, {}],
  ['asdf qwer', null, {}],
  ['how much does it cost', null, {}],
  ['can you order me a pizza', null, {}],
];

/* ------------------------------------------------------------------ keyword baseline */
const BASE_INTENTS = [
  ['cancel', ['cancel']], ['join', ['join', 'sign me up', 'book']], ['my_signups', ['my activities', 'signed up']],
  ['why_status', ['waitlist']], ['save_prefs', ['remember', 'save']], ['ngo_status', ['forecast']], ['ngo_needs', ['need more volunteers']],
  ['post_help', ['post']], ['admin_pending', ['verification']], ['smartfill', ['smart fill']], ['help', ['help']],
  ['greet', ['hi', 'hello']], ['thanks', ['thank']], ['reset', ['start over']], ['find', ['find', 'show', 'search', 'volunteer', 'activities', 'opportunities']],
];
const BASE_CITIES = { Cairo: 'cairo', Giza: 'giza', Alexandria: 'alexandria', Mansoura: 'mansoura' };
const BASE_CAUSES = { Food: 'food', Education: 'education', Health: 'health', Environment: 'environment', Community: 'community' };
const BASE_SKILLS = { Teaching: 'teach', Medical: 'medical', 'Graphic design': 'design', Accounting: 'accounting', Photography: 'photo' };
const BASE_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function baseline(text) {
  const t = text.toLowerCase();
  const intent = BASE_INTENTS.find(([, ws]) => ws.some((w) => t.includes(w)))?.[0] ?? null;
  const pickAll = (dict) => Object.entries(dict).filter(([, w]) => t.includes(w)).map(([k]) => k);
  const days = BASE_DAYS.map((d, i) => (t.includes(d) ? i : -1)).filter((i) => i >= 0);
  const entities = { cities: pickAll(BASE_CITIES), causes: pickAll(BASE_CAUSES), skills: pickAll(BASE_SKILLS), days };
  if (t.includes('online')) entities.mode = 'Online';
  if (t.includes('morning')) entities.time = [6, 12];
  if (t.includes('evening')) entities.time = [17, 23];
  if (t.includes('tomorrow')) entities.date = 'tomorrow';
  return { intent: intent ?? (entities.cities.length + entities.causes.length + entities.skills.length ? 'find' : null), entities };
}

/* ------------------------------------------------------------------ the assistant */
function assistant(text) {
  const parsed = parse(text, { now: NOW });
  const e = parsed.entities;
  return {
    intent: chooseIntent(parsed, null),
    entities: { cities: e.cities, causes: e.causes, skills: e.skills, days: e.days, mode: e.mode, time: e.timeWindow, date: e.dateRange?.label, transport: e.transport, ordinal: e.ordinal, urgent: e.urgent || undefined },
  };
}

/* ------------------------------------------------------------------ scoring */
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sortArr = (v) => (Array.isArray(v) ? [...v].sort() : v);

function evaluate(system) {
  let intentOk = 0; let slotsTotal = 0; let slotsOk = 0; let fully = 0;
  const groups = {};
  const errors = [];
  for (const [text, intent, expected] of SET) {
    const out = system(text);
    const iOk = out.intent === intent;
    intentOk += iOk;
    let allSlots = true;
    for (const [k, v] of Object.entries(expected)) {
      slotsTotal += 1;
      const ok = same(sortArr(out.entities[k]), sortArr(v));
      slotsOk += ok; allSlots &&= ok;
    }
    fully += iOk && allSlots;
    const group = /[؀-ۿ]/.test(text) ? 'Arabic' : /teching|alexandira|medicl|mansora|volunter|oportunities|wensday|envirnment|activites|photografy|acounting|onlne|comunity|educaton|tommorow|anythin|voluntering|upp|frist/.test(text) ? 'Typos' : 'English';
    groups[group] ??= { n: 0, ok: 0 };
    groups[group].n += 1; groups[group].ok += iOk && allSlots;
    if (!(iOk && allSlots)) errors.push({ text, expected: intent, got: out.intent, slots: Object.fromEntries(Object.keys(expected).map((k) => [k, out.entities[k]])) });
  }
  return { intent: intentOk / SET.length, slots: slotsOk / slotsTotal, fully: fully / SET.length, groups, errors, slotsTotal };
}

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const a = evaluate(assistant);
const b = evaluate(baseline);
console.log(`ATHAR assistant NLU evaluation: ${SET.length} labelled messages, ${a.slotsTotal} labelled slots\n`);
console.log('| System | Intent accuracy | Slot accuracy | Fully correct | English | With typos | Arabic |');
console.log('|---|---|---|---|---|---|---|');
for (const [name, r] of [['Keyword baseline', b], ['ATHAR assistant', a]]) {
  const g = (k) => (r.groups[k] ? `${r.groups[k].ok}/${r.groups[k].n}` : '-');
  console.log(`| ${name} | ${pct(r.intent)} | ${pct(r.slots)} | ${pct(r.fully)} | ${g('English')} | ${g('Typos')} | ${g('Arabic')} |`);
}
console.log(`\nMessages the assistant still gets wrong (${a.errors.length}):`);
for (const e of a.errors) console.log(`- "${e.text}": expected ${e.expected}, got ${e.got} ${JSON.stringify(e.slots)}`);
if (process.argv.includes('--strict') && a.fully < 0.9) { console.error('Below the 90% regression threshold.'); process.exit(1); }
