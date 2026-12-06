/*
 * Monte Carlo evaluation of the sign-up policies (no database needed):  npm run eval:fill
 *
 * Question: when volunteers sometimes do not turn up, which policy staffs an activity best without crowding it?
 *   A  Fixed capacity        accept exactly N sign-ups (what most sign-up sheets do)
 *   B  Flat 20% overbooking  accept up to ceil(1.2 N)
 *   C  Smart Fill            accept while P(at least N turn up) < 0.90, never above 1.25 N  (the ATHAR policy)
 *   D  Smart Fill, cap 1.5 N same rule with a higher cap, to show how much the safety cap limits coverage
 *
 * The policies only see ESTIMATED reliability (from a short history, with the Beta(7,3) prior), never the true
 * show-up probability. Volunteers are drawn from a mixture: 55% very reliable, 30% average, 15% flaky.
 * Scenario 2 adds a shared shock (bad weather, strike): 15% of events have everybody's show-up chance cut by 30%.
 */
import { decideAcceptance, reliability } from '../src/services/attendance.js';
import { clamp, mulberry32, normal, shuffle } from './lib-random.js';

const SEED = Number(process.argv.find((a) => a.startsWith('--seed='))?.split('=')[1] ?? 2026);
const EVENTS = Number(process.argv.find((a) => a.startsWith('--events='))?.split('=')[1] ?? 10000);
const rnd = mulberry32(SEED);

function drawVolunteer() {
  const u = rnd();
  const p = u < 0.55 ? clamp(0.93 + 0.04 * normal(rnd), 0.7, 0.99) : u < 0.85 ? clamp(0.75 + 0.08 * normal(rnd), 0.5, 0.9) : clamp(0.45 + 0.12 * normal(rnd), 0.15, 0.7);
  const history = Math.floor(rnd() * 9); // 0..8 earlier activities
  let attended = 0;
  for (let i = 0; i < history; i += 1) if (rnd() < p) attended += 1;
  return { pTrue: p, pEstimated: reliability({ attended, noShow: history - attended }) };
}

const policies = {
  'A  Fixed capacity': (N, confirmed) => confirmed.length < N,
  'B  Flat 20% overbooking': (N, confirmed) => confirmed.length < Math.ceil(1.2 * N),
  'C  Smart Fill (ATHAR, cap 125%)': (N, confirmed) => decideAcceptance({ capacity: N, smartFill: true, confirmedProbs: confirmed.map((v) => v.pEstimated) }).accept,
  'D  Smart Fill, cap 150% (sensitivity)': (N, confirmed) => decideAcceptance({ capacity: N, smartFill: true, maxRatio: 1.5, confirmedProbs: confirmed.map((v) => v.pEstimated) }).accept,
};

function runEvent(N, accept, shock) {
  const interested = shuffle(rnd, Array.from({ length: Math.round(N * 2) }, drawVolunteer));
  const confirmed = [];
  for (const v of interested) if (accept(N, confirmed)) confirmed.push(v);
  const factor = shock ? 0.7 : 1;
  let shows = 0;
  for (const v of confirmed) if (rnd() < v.pTrue * factor) shows += 1;
  return { confirmed: confirmed.length, shows };
}

function evaluate(N, shockRate) {
  const out = {};
  for (const [name, accept] of Object.entries(policies)) {
    let staffed = 0; let shortfall = 0; let surplus = 0; let crowded = 0; let confirmed = 0;
    const local = mulberry32(SEED + N); // same events for every policy (paired comparison)
    for (let e = 0; e < EVENTS; e += 1) {
      const shock = local() < shockRate;
      const r = runEvent(N, accept, shock);
      staffed += r.shows >= N ? 1 : 0;
      shortfall += Math.max(N - r.shows, 0);
      surplus += Math.max(r.shows - N, 0);
      crowded += r.shows - N >= Math.ceil(0.15 * N) ? 1 : 0;
      confirmed += r.confirmed;
    }
    out[name] = { staffed: staffed / EVENTS, shortfall: shortfall / EVENTS, surplus: surplus / EVENTS, crowded: crowded / EVENTS, confirmed: confirmed / EVENTS };
  }
  return out;
}

const pct = (x) => `${(x * 100).toFixed(1)}%`;
console.log(`# Sign-up policy simulation (seed ${SEED}, ${EVENTS.toLocaleString()} events per cell)\n`);
for (const [title, shockRate] of [['Scenario 1: independent no-shows', 0], ['Scenario 2: 15% of events hit by a shared shock (show-up chance x0.7)', 0.15]]) {
  console.log(`## ${title}\n`);
  console.log('| Capacity N | Policy | Fully staffed | Avg missing volunteers | Avg surplus on site | Crowded (>= +15%) | Avg confirmed |');
  console.log('| ---: | --- | ---: | ---: | ---: | ---: | ---: |');
  for (const N of [10, 20, 40]) {
    const res = evaluate(N, shockRate);
    for (const [name, m] of Object.entries(res)) {
      console.log(`| ${N} | ${name} | ${pct(m.staffed)} | ${m.shortfall.toFixed(2)} | ${m.surplus.toFixed(2)} | ${pct(m.crowded)} | ${m.confirmed.toFixed(1)} |`);
    }
  }
  console.log('');
}
