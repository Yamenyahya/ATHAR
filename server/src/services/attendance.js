/*
 * Attendance model and the Smart Fill sign-up policy (pure functions, no database access).
 *
 * 1. Reliability of one volunteer = probability they turn up after confirming.
 *    Estimated with a Beta(7, 3) prior (prior mean 0.70) updated by their history:
 *        p = (attended + 7) / (attended + no_show + 10)
 *    The prior makes the estimate sensible for new volunteers (sparse data) and stops one
 *    bad day from marking someone as unreliable forever.
 *
 * 2. Attendance of a group of confirmed volunteers is a sum of independent Bernoulli trials with
 *    different probabilities (a Poisson-binomial distribution), computed exactly by dynamic programming.
 *
 * 3. Smart Fill policy: when capacity is reached, keep accepting sign-ups only while the probability
 *    that at least `capacity` people really turn up is below TARGET, and never beyond 125% of capacity.
 */
export const PRIOR = { attended: 7, noShow: 3 };
export const SMART_FILL = { target: 0.9, maxOverbookRatio: 1.25 };

export const reliability = ({ attended = 0, noShow = 0 } = {}) =>
  (attended + PRIOR.attended) / (attended + noShow + PRIOR.attended + PRIOR.noShow);

export const overbookLimit = (capacity, ratio = SMART_FILL.maxOverbookRatio) => Math.floor(capacity * ratio);

/* Probability mass function of the number of people who show up. dist[k] = P(exactly k show up). */
export function attendanceDistribution(probs) {
  let dist = [1];
  for (const p of probs) {
    const next = new Array(dist.length + 1).fill(0);
    for (let k = 0; k < dist.length; k += 1) {
      next[k] += dist[k] * (1 - p);
      next[k + 1] += dist[k] * p;
    }
    dist = next;
  }
  return dist;
}

export const probAtLeast = (probs, k) => {
  if (k <= 0) return 1;
  const dist = attendanceDistribution(probs);
  let total = 0;
  for (let i = k; i < dist.length; i += 1) total += dist[i];
  return Math.min(total, 1);
};

export const expectedAttendance = (probs) => probs.reduce((a, b) => a + b, 0);

/* Should one more volunteer be confirmed right now? */
export function decideAcceptance({ capacity, smartFill, confirmedProbs, target = SMART_FILL.target, maxRatio = SMART_FILL.maxOverbookRatio }) {
  const confirmed = confirmedProbs.length;
  if (confirmed < capacity) return { accept: true, reason: 'spot_available' };
  if (!smartFill) return { accept: false, reason: 'full' };
  if (confirmed >= overbookLimit(capacity, maxRatio)) return { accept: false, reason: 'overbook_limit_reached' };
  const probability = probAtLeast(confirmedProbs, capacity);
  if (probability >= target) {
    return { accept: false, reason: 'target_confidence_met', probability: round(probability) };
  }
  return { accept: true, reason: 'overbooked_to_cover_expected_no_shows', probability: round(probability) };
}

/* Forecast shown to the NGO for one activity. */
export function fillPlan({ capacity, smartFill, confirmedProbs }) {
  const dist = attendanceDistribution(confirmedProbs);
  let expectedShortfall = 0;
  let expectedSurplus = 0;
  dist.forEach((mass, k) => {
    expectedShortfall += mass * Math.max(capacity - k, 0);
    expectedSurplus += mass * Math.max(k - capacity, 0);
  });
  const pMeets = probAtLeast(confirmedProbs, capacity);
  const mean = confirmedProbs.length ? expectedAttendance(confirmedProbs) / confirmedProbs.length : PRIOR.attended / (PRIOR.attended + PRIOR.noShow);

  /* How many more average volunteers would be needed to reach the target confidence? */
  const room = Math.max(overbookLimit(capacity) - confirmedProbs.length, 0);
  let extraNeeded = 0;
  let probs = [...confirmedProbs];
  while (probAtLeast(probs, capacity) < SMART_FILL.target && extraNeeded < room) {
    probs = [...probs, mean];
    extraNeeded += 1;
  }
  const reachable = probAtLeast(probs, capacity) >= SMART_FILL.target;

  return {
    capacity,
    confirmed: confirmedProbs.length,
    smartFill,
    target: SMART_FILL.target,
    maxConfirmed: overbookLimit(capacity),
    expectedAttendance: round(expectedAttendance(confirmedProbs), 1),
    probabilityOfEnoughVolunteers: round(pMeets),
    expectedShortfall: round(expectedShortfall, 2),
    expectedSurplus: round(expectedSurplus, 2),
    additionalSignupsToReachTarget: reachable ? extraNeeded : null,
    distribution: dist.map((x) => round(x, 4)),
    advice: advise({ pMeets, smartFill, reachable, extraNeeded, confirmed: confirmedProbs.length, capacity }),
  };
}

function advise({ pMeets, smartFill, reachable, extraNeeded, confirmed, capacity }) {
  if (pMeets >= SMART_FILL.target) {
    return `Good coverage: about ${Math.round(pMeets * 100)}% chance that at least ${capacity} volunteers turn up.`;
  }
  if (!reachable) {
    return `Even at the maximum of ${overbookLimit(capacity)} sign-ups the target confidence is not reachable. Consider recruiting more reliable volunteers.`;
  }
  const base = `Only ${Math.round(pMeets * 100)}% chance that ${capacity} volunteers turn up. About ${extraNeeded} more sign-up${extraNeeded === 1 ? '' : 's'} would reach ${Math.round(SMART_FILL.target * 100)}%.`;
  return smartFill ? `${base} Smart Fill will keep accepting sign-ups.` : `${base} Turn on Smart Fill to accept them automatically.`;
}

export function round(value, digits = 3) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
