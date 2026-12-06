import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { attendanceDistribution, decideAcceptance, fillPlan, probAtLeast, reliability } from '../src/services/attendance.js';
import { availabilityFit, cairoParts, rankOpportunities, scoreOpportunity, WEIGHTS } from '../src/services/matching.js';

/* Brute force over all 2^n outcomes, to check the dynamic-programming distribution. */
function bruteForce(probs) {
  const dist = new Array(probs.length + 1).fill(0);
  for (let mask = 0; mask < 2 ** probs.length; mask += 1) {
    let p = 1; let k = 0;
    probs.forEach((q, i) => { if (mask & (1 << i)) { p *= q; k += 1; } else p *= 1 - q; });
    dist[k] += p;
  }
  return dist;
}

describe('attendance model', () => {
  it('reliability uses a 0.70 prior for new volunteers and moves with history', () => {
    assert.equal(reliability({}), 0.7);
    assert.ok(reliability({ attended: 20 }) > 0.85);
    assert.ok(reliability({ noShow: 10 }) < 0.4);
    assert.ok(reliability({ attended: 1, noShow: 1 }) > 0.5 && reliability({ attended: 1, noShow: 1 }) < 0.7);
  });
  it('attendance distribution matches brute-force enumeration and sums to 1', () => {
    for (const probs of [[0.9], [0.5, 0.5], [0.9, 0.3, 0.7, 0.1], [0.44, 0.44, 0.44, 0.44, 0.99]]) {
      const dp = attendanceDistribution(probs);
      const bf = bruteForce(probs);
      dp.forEach((v, i) => assert.ok(Math.abs(v - bf[i]) < 1e-12));
      assert.ok(Math.abs(dp.reduce((a, b) => a + b, 0) - 1) < 1e-12);
    }
  });
  it('probAtLeast handles edge cases', () => {
    assert.equal(probAtLeast([0.5, 0.5], 0), 1);
    assert.equal(probAtLeast([0.5, 0.5], 3), 0);
    assert.ok(Math.abs(probAtLeast([0.5, 0.5], 1) - 0.75) < 1e-12);
  });
  it('decideAcceptance explains every outcome', () => {
    assert.equal(decideAcceptance({ capacity: 3, smartFill: false, confirmedProbs: [0.9, 0.9] }).reason, 'spot_available');
    assert.equal(decideAcceptance({ capacity: 2, smartFill: false, confirmedProbs: [0.9, 0.9] }).reason, 'full');
    assert.equal(decideAcceptance({ capacity: 4, smartFill: true, confirmedProbs: Array(4).fill(0.5) }).reason, 'overbooked_to_cover_expected_no_shows');
    assert.equal(decideAcceptance({ capacity: 2, smartFill: true, confirmedProbs: [0.5, 0.5] }).reason, 'overbook_limit_reached'); // 125% of 2 rounds down to 2
    assert.equal(decideAcceptance({ capacity: 4, smartFill: true, confirmedProbs: Array(4).fill(0.999) }).reason, 'target_confidence_met');
    assert.equal(decideAcceptance({ capacity: 4, smartFill: true, confirmedProbs: Array(5).fill(0.3) }).reason, 'overbook_limit_reached');
  });
  it('fill plan reports shortfall, surplus and extra sign-ups needed', () => {
    const plan = fillPlan({ capacity: 10, smartFill: true, confirmedProbs: Array(10).fill(0.95) });
    assert.ok(plan.probabilityOfEnoughVolunteers < 0.7);
    assert.ok(plan.expectedShortfall > 0.3);
    assert.ok(plan.additionalSignupsToReachTarget >= 1 && plan.additionalSignupsToReachTarget <= 2);
    const hopeless = fillPlan({ capacity: 10, smartFill: true, confirmedProbs: Array(10).fill(0.6) });
    assert.equal(hopeless.additionalSignupsToReachTarget, null);
    assert.match(hopeless.advice, /not reachable/);
  });
});

describe('matching engine', () => {
  it('weights sum to 1', () => assert.ok(Math.abs(Object.values(WEIGHTS).reduce((a, b) => a + b, 0) - 1) < 1e-12));
  it('converts a UTC instant to Cairo weekday and hour', () => {
    const p = cairoParts('2026-11-27T08:00:00Z'); // Friday 10:00 Cairo (UTC+2)
    assert.equal(p.weekday, 5); assert.equal(p.hour, 10);
  });
  it('availability fit is the covered share of the activity hours (unknown without slots)', () => {
    const fri = (h) => [{ weekday: 5, start_hour: h[0], end_hour: h[1] }];
    assert.equal(availabilityFit(fri([8, 16]), '2026-11-27T08:00:00Z', 2), 1);     // free 8-16, activity 10-12
    assert.equal(availabilityFit(fri([8, 11]), '2026-11-27T08:00:00Z', 2), 0.5);   // free until 11, activity 10-12
    assert.equal(availabilityFit(fri([8, 16]), '2026-11-28T08:00:00Z', 2), 0);     // Saturday: not free
    assert.equal(availabilityFit([], '2026-11-27T08:00:00Z', 2), null);
  });

  const base = { id: 'a', status: 'open', cause: 'Education', city: 'Cairo', mode: 'On-site', requiredSkills: [], startsAt: '2030-01-04T08:00:00Z', durationHours: 2, urgent: false, capacity: 10, confirmedCount: 0, organizationVerified: true };
  const vol = { city: 'Cairo', skills: ['Teaching'], interests: ['Education'], availability: [{ weekday: 5, start_hour: 8, end_hour: 16 }] };

  it('scores a perfect match higher than a poor one and explains why', () => {
    const good = scoreOpportunity(vol, { ...base, requiredSkills: ['Teaching'] });
    const poor = scoreOpportunity(vol, { ...base, requiredSkills: ['Medical'], city: 'Alexandria', cause: 'Food', organizationVerified: false });
    assert.ok(good.score > poor.score + 25);
    assert.ok(good.reasons.includes('Uses your Teaching skill'));
    assert.ok(good.reasons.includes('Fits your weekly availability'));
  });
  it('uses neutral values for a brand-new volunteer instead of failing (cold start)', () => {
    const s = scoreOpportunity({ skills: [], interests: [], availability: [] }, base);
    assert.ok(s.score > 40 && s.score < 80);
    assert.ok(s.reasons.some((r) => /Add your free hours/.test(r)));
  });
  it('penalises full activities and marks them as waitlist', () => {
    const open = scoreOpportunity(vol, base);
    const full = scoreOpportunity(vol, { ...base, confirmedCount: 10 });
    assert.ok(full.score < open.score);
    assert.equal(full.waitlist, true);
  });
  it('removes clashes, past, cancelled and already-joined activities', () => {
    const now = new Date('2030-01-01T00:00:00Z');
    const opps = [
      { ...base, id: 'ok', startsAt: '2030-01-04T08:00:00Z' },
      { ...base, id: 'clash', startsAt: '2030-01-04T09:00:00Z' },
      { ...base, id: 'past', startsAt: '2029-12-01T08:00:00Z' },
      { ...base, id: 'cancelled', status: 'cancelled' },
      { ...base, id: 'joined' },
    ];
    const ranked = rankOpportunities(vol, opps, { now, busy: [{ startsAt: '2030-01-04T08:30:00Z', durationHours: 2 }], joinedIds: new Set(['joined']) });
    assert.deepEqual(ranked.map((r) => r.opportunity.id), []);
    const free = rankOpportunities(vol, opps, { now, joinedIds: new Set(['joined']) });
    assert.deepEqual(free.map((r) => r.opportunity.id).sort(), ['clash', 'ok']);
  });
});
