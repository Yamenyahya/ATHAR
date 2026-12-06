/*
 * Offline evaluation of the match-score ranking (no database needed):  npm run eval:matching
 *
 * Part 1  Six representative volunteer queries with hand-labelled "best" activities (small, readable gold set).
 * Part 2  A simulated population of 400 volunteers x 60 activities. A hidden behaviour model decides which
 *         activities each volunteer would really join; rankers only see the (incomplete, noisy) profile.
 *         Compared: soonest-first baseline, random order, and match-score-v1. Plus a leave-one-criterion-out ablation.
 *
 * IMPORTANT LIMITATION: Part 2 uses synthetic behaviour. It checks that the ranking behaves sensibly when volunteer
 * preferences follow the assumptions in the documentation; it does not prove real volunteers behave that way.
 */
import { rankOpportunities, scoreOpportunity, WEIGHTS } from '../src/services/matching.js';
import { CAUSES, CITIES, SKILLS } from '../src/constants.js';
import { clamp, mulberry32, normal, pick, shuffle } from './lib-random.js';

const SEED = Number(process.argv.find((a) => a.startsWith('--seed='))?.split('=')[1] ?? 2026);
const NOW = new Date('2030-01-01T00:00:00Z'); // a Tuesday. Day numbers below are days of January 2030: 1 Tue, 3 Thu, 4 Fri, 5 Sat, 6 Sun, 8 Tue
const at = (day, hour) => `2030-01-${String(day).padStart(2, '0')}T${String(hour - 2).padStart(2, '0')}:00:00Z`; // Cairo = UTC+2

const mk = (o) => ({ status: 'open', mode: 'On-site', requiredSkills: [], urgent: false, capacity: 20, confirmedCount: 5, organizationVerified: true, durationHours: 3, ...o });

/* ---------------- Part 1: hand-labelled queries ---------------- */
const catalogue = [
  mk({ id: 'meal-boxes', title: 'Pack meal boxes (Cairo)', cause: 'Food', city: 'Cairo', startsAt: at(8, 18), urgent: true, confirmedCount: 15 }),
  mk({ id: 'maths-tutoring', title: 'Maths tutoring (Giza)', cause: 'Education', city: 'Giza', startsAt: at(4, 11), requiredSkills: ['Teaching'], capacity: 6, confirmedCount: 1 }),
  mk({ id: 'medical-desk', title: 'Medical camp desk (Alexandria)', cause: 'Health', city: 'Alexandria', startsAt: at(3, 9), requiredSkills: ['Medical'], capacity: 10, confirmedCount: 8, urgent: true }),
  mk({ id: 'river-clean', title: 'Riverbank clean-up (Cairo)', cause: 'Environment', city: 'Cairo', startsAt: at(5, 9), capacity: 40, confirmedCount: 10 }),
  mk({ id: 'poster-design', title: 'Poster design (online)', cause: 'Community', city: 'Mansoura', mode: 'Online', startsAt: at(5, 14), requiredSkills: ['Graphic design'], capacity: 3, confirmedCount: 1, organizationVerified: false }),
  mk({ id: 'reading-circle', title: 'Reading circle (Alexandria)', cause: 'Education', city: 'Alexandria', startsAt: at(5, 12), capacity: 8, confirmedCount: 2 }),
  mk({ id: 'books', title: 'Year-end books (online)', cause: 'Community', city: 'Cairo', mode: 'Online', startsAt: at(6, 18), requiredSkills: ['Accounting'], capacity: 3, confirmedCount: 0 }),
  mk({ id: 'tree-planting', title: 'Tree planting (Mansoura)', cause: 'Environment', city: 'Mansoura', startsAt: at(4, 9), capacity: 25, confirmedCount: 12 }),
  mk({ id: 'eye-camp', title: 'Eye-screening camp (Cairo)', cause: 'Health', city: 'Cairo', startsAt: at(4, 10), requiredSkills: ['Medical'], capacity: 12, confirmedCount: 4 }),
  mk({ id: 'weekday-evening', title: 'Evening homework club (Cairo)', cause: 'Education', city: 'Cairo', startsAt: at(1, 18), requiredSkills: ['Teaching'], capacity: 5, confirmedCount: 1 }),
];
const free = (weekday, a, b) => ({ weekday, start_hour: a, end_hour: b });
const queries = [
  { name: 'Cairo teacher, free Fridays', v: { city: 'Cairo', skills: ['Teaching'], interests: ['Education'], availability: [free(5, 8, 16)] }, best: ['weekday-evening', 'maths-tutoring'], note: 'Teaching skill + education; Friday free (weekday-evening is Tuesday so should NOT win)' , expectTop: 'maths-tutoring' },
  { name: 'Alexandria medical student, free Thursdays', v: { city: 'Alexandria', skills: ['Medical'], interests: ['Health'], availability: [free(4, 8, 14)] }, expectTop: 'medical-desk' },
  { name: 'Cairo designer, free weekends, no city preference for online', v: { city: 'Cairo', skills: ['Graphic design'], interests: ['Community'], availability: [free(5, 10, 20), free(6, 10, 20)] }, expectTop: 'poster-design' },
  { name: 'New volunteer, empty profile (cold start)', v: { skills: [], interests: [], availability: [] }, expectTop: null },
  { name: 'Cairo, cares about food, free Tuesday evenings', v: { city: 'Cairo', skills: [], interests: ['Food'], availability: [free(2, 17, 22)] }, expectTop: 'meal-boxes' },
  { name: 'Mansoura, outdoors, free Fridays', v: { city: 'Mansoura', skills: [], interests: ['Environment'], availability: [free(5, 7, 14)] }, expectTop: 'tree-planting' },
];

console.log(`# Match-score evaluation (seed ${SEED})\n`);
console.log('## Part 1: representative queries\n');
console.log('| Query | Expected top pick | match-score top 3 | Baseline (soonest) rank | Rank (final ranker) | Rank with x0.6 outside-hours penalty (rejected experiment) | Result |');
console.log('| --- | --- | --- | ---: | ---: | ---: | --- |');
let hits = 0; let judged = 0; let baselineHits = 0; let penHits = 0;
const withPenalty = (v) => catalogue.filter((o) => o.status === 'open' && new Date(o.startsAt) > NOW)
  .map((o) => { const sc = scoreOpportunity(v, o); const t = Object.entries(WEIGHTS).reduce((sum, [k, w]) => sum + w * sc.parts[k], 0) * (sc.waitlist ? 0.85 : 1) * (sc.parts.availability === 0 ? 0.6 : 1); return { id: o.id, t }; })
  .sort((a, b) => b.t - a.t).map((x) => x.id);
for (const q of queries) {
  const ranked = rankOpportunities(q.v, catalogue, { now: NOW }).map((r) => r.opportunity.id);
  const baseline = [...catalogue].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)).map((o) => o.id);
  const top3 = ranked.slice(0, 3).join(', ');
  if (q.expectTop) {
    judged += 1;
    const rank = ranked.indexOf(q.expectTop) + 1;
    const base = baseline.indexOf(q.expectTop) + 1;
    const pRank = withPenalty(q.v).indexOf(q.expectTop) + 1;
    if (pRank === 1) penHits += 1;
    if (rank === 1) hits += 1;
    if (base === 1) baselineHits += 1;
    console.log(`| ${q.name} | ${q.expectTop} | ${top3} | ${base} | ${rank} | ${pRank} | ${rank === 1 ? 'top-1' : rank <= 3 ? 'top-3' : 'miss'} |`);
  } else {
    console.log(`| ${q.name} | (no preference) | ${top3} | n/a | n/a | n/a | scores finite and ordered: ${ranked.length > 0 && scoreOpportunity(q.v, catalogue[0]).score > 0 ? 'yes' : 'no'} |`);
  }
}
console.log(`\nTop-1 accuracy on judged queries: final ranker ${hits}/${judged}, with the rejected outside-hours penalty ${penHits}/${judged}, soonest-first baseline ${baselineHits}/${judged}.\n`);

/* ---------------- Part 2: simulated population ---------------- */
const rnd = mulberry32(SEED);
const randomOpportunity = (i) => {
  const skillBased = rnd() < 0.35;
  const online = rnd() < 0.15;
  return mk({
    id: `o${i}`, cause: pick(rnd, CAUSES), city: pick(rnd, CITIES), mode: online ? 'Online' : 'On-site',
    startsAt: at(2 + Math.floor(rnd() * 12), 8 + Math.floor(rnd() * 11)),
    requiredSkills: skillBased ? shuffle(rnd, SKILLS).slice(0, 1 + Math.floor(rnd() * 2)) : [],
    urgent: rnd() < 0.15, capacity: 5 + Math.floor(rnd() * 55), confirmedCount: 0, organizationVerified: rnd() < 0.8, durationHours: 2 + Math.floor(rnd() * 4),
  });
};
const opps = Array.from({ length: 60 }, (_, i) => { const o = randomOpportunity(i); o.confirmedCount = Math.floor(rnd() * o.capacity * 0.9); return o; });

function randomVolunteer() {
  const truth = {
    city: pick(rnd, CITIES),
    skills: rnd() < 0.3 ? [] : shuffle(rnd, SKILLS).slice(0, 1 + Math.floor(rnd() * 2)),
    interests: shuffle(rnd, CAUSES).slice(0, 1 + Math.floor(rnd() * 2)),
    slots: Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => { const a = 7 + Math.floor(rnd() * 8); return free(Math.floor(rnd() * 7), a, a + 4 + Math.floor(rnd() * 5)); }),
  };
  /* What the platform actually knows: profiles are often incomplete or slightly wrong. */
  const declared = {
    city: rnd() < 0.9 ? truth.city : undefined,
    skills: rnd() < 0.75 ? truth.skills : [],
    interests: rnd() < 0.75 ? truth.interests : [],
    availability: rnd() < 0.85 ? truth.slots : [],
  };
  return { truth, declared, taste: new Map() };
}

/* Hidden behaviour model: utility of joining. Weights differ from the ranker's on purpose; noise and personal taste added. */
function utility(vol, o) {
  const t = vol.truth;
  const need = o.requiredSkills.length ? o.requiredSkills.filter((s) => t.skills.includes(s)).length / o.requiredSkills.length : 0.4;
  const interest = t.interests.includes(o.cause) ? 1 : 0;
  const place = o.mode === 'Online' ? 0.8 : o.city === t.city ? 1 : 0;
  const fit = scoreFit(t.slots, o);
  if (!vol.taste.has(o.id)) vol.taste.set(o.id, normal(rnd));
  return 2.2 * interest + 1.8 * need + 1.6 * place + 1.4 * fit + 0.5 * (o.urgent ? 1 : 0) + 0.6 * vol.taste.get(o.id) + 0.4 * normal(rnd);
}
const scoreFit = (slots, o) => scoreOpportunity({ skills: [], interests: [], availability: slots }, o).parts.availability;

const N_VOL = 400; const K = 5; const THRESH = 3.9;
const vols = Array.from({ length: N_VOL }, randomVolunteer);

const dcg = (gains) => gains.reduce((s, g, i) => s + g / Math.log2(i + 2), 0);
function evalRanker(name, rankFn, skipPenalty = false) {
  let ndcg = 0; let prec = 0; let hit = 0; let used = 0;
  for (const v of vols) {
    const util = new Map(opps.map((o) => [o.id, utility(v, o)]));
    const relevant = new Set(opps.filter((o) => util.get(o.id) > THRESH).map((o) => o.id));
    if (relevant.size === 0) continue;
    used += 1;
    const order = rankFn(v).slice(0, K);
    const gains = order.map((o) => (relevant.has(o.id) ? 1 : 0));
    const ideal = dcg(Array(Math.min(K, relevant.size)).fill(1));
    ndcg += dcg(gains) / ideal;
    prec += gains.reduce((a, b) => a + b, 0) / K;
    hit += gains.some(Boolean) ? 1 : 0;
  }
  return { name, ndcg: ndcg / used, prec: prec / used, hit: hit / used, used };
}

const soonest = () => [...opps].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
const randomOrder = () => shuffle(rnd, opps);
const vAvail = (v) => v.declared.availability.length > 0;
const ranker = (weights, usePenalty = false) => (v) => opps
  .map((o) => { const s = scoreOpportunity(v.declared, o); const total = Object.entries(weights).reduce((sum, [k, w]) => sum + w * s.parts[k], 0) * (s.waitlist ? 0.85 : 1) * (usePenalty && s.parts.availability === 0 && vAvail(v) ? 0.6 : 1); return { o, total }; })
  .sort((a, b) => b.total - a.total).map((x) => x.o);

const results = [
  evalRanker('Baseline: soonest first', soonest),
  (() => { const runs = Array.from({ length: 20 }, () => evalRanker('r', randomOrder)); const avg = (k) => runs.reduce((s, r) => s + r[k], 0) / runs.length; return { name: 'Random order (mean of 20)', ndcg: avg('ndcg'), prec: avg('prec'), hit: avg('hit'), used: runs[0].used }; })(),
  evalRanker('match-score-v1 (all criteria, final)', ranker(WEIGHTS, false)),
  evalRanker('Rejected experiment: + outside-hours penalty x0.6', ranker(WEIGHTS, true)),
];
const f = (x) => x.toFixed(3);
console.log('## Part 2: simulated population (400 volunteers, 60 activities, top-5 lists)\n');
console.log('| Ranker | NDCG@5 | Precision@5 | Hit-rate@5 |');
console.log('| --- | ---: | ---: | ---: |');
for (const r of results) console.log(`| ${r.name} | ${f(r.ndcg)} | ${f(r.prec)} | ${f(r.hit)} |`);
console.log(`\n(${results[0].used} of ${N_VOL} volunteers had at least one relevant activity.)\n`);

console.log('### Ablation: drop one criterion at a time\n');
console.log('| Criterion removed | NDCG@5 | change vs full model |');
console.log('| --- | ---: | ---: |');
const full = results[2].ndcg;
for (const key of Object.keys(WEIGHTS)) {
  const w = { ...WEIGHTS, [key]: 0 };
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  const r = evalRanker(key, ranker(Object.fromEntries(Object.entries(w).map(([k, x]) => [k, x / sum]))));
  console.log(`| ${key} | ${f(r.ndcg)} | ${(r.ndcg - full >= 0 ? '+' : '') + f(r.ndcg - full)} |`);
}
console.log('');
