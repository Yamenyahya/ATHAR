# Match-score evaluation (seed 2026)

## Part 1: representative queries

| Query | Expected top pick | match-score top 3 | Baseline (soonest) rank | Rank (final ranker) | Rank with x0.6 outside-hours penalty (rejected experiment) | Result |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Cairo teacher, free Fridays | maths-tutoring | maths-tutoring, weekday-evening, tree-planting | 5 | 1 | 1 | top-1 |
| Alexandria medical student, free Thursdays | medical-desk | medical-desk, eye-camp, reading-circle | 2 | 1 | 1 | top-1 |
| Cairo designer, free weekends, no city preference for online | poster-design | poster-design, river-clean, reading-circle | 8 | 1 | 1 | top-1 |
| New volunteer, empty profile (cold start) | (no preference) | meal-boxes, river-clean, reading-circle | n/a | n/a | n/a | scores finite and ordered: yes |
| Cairo, cares about food, free Tuesday evenings | meal-boxes | meal-boxes, weekday-evening, river-clean | 10 | 1 | 1 | top-1 |
| Mansoura, outdoors, free Fridays | tree-planting | tree-planting, river-clean, meal-boxes | 3 | 1 | 1 | top-1 |

Top-1 accuracy on judged queries: final ranker 5/5, with the rejected outside-hours penalty 5/5, soonest-first baseline 0/5.

## Part 2: simulated population (400 volunteers, 60 activities, top-5 lists)

| Ranker | NDCG@5 | Precision@5 | Hit-rate@5 |
| --- | ---: | ---: | ---: |
| Baseline: soonest first | 0.131 | 0.118 | 0.480 |
| Random order (mean of 20) | 0.129 | 0.125 | 0.486 |
| match-score-v1 (all criteria, final) | 0.619 | 0.562 | 0.958 |
| Rejected experiment: + outside-hours penalty x0.6 | 0.533 | 0.470 | 0.915 |

(400 of 400 volunteers had at least one relevant activity.)

### Ablation: drop one criterion at a time

| Criterion removed | NDCG@5 | change vs full model |
| --- | ---: | ---: |
| skill | 0.586 | -0.032 |
| availability | 0.618 | -0.001 |
| location | 0.479 | -0.139 |
| cause | 0.433 | -0.185 |
| urgency | 0.614 | -0.004 |
| trust | 0.631 | +0.012 |

