# Measured API response times

Conditions: one API process and PostgreSQL 16 on the same machine (2 vCPU Intel Xeon 2.3 GHz, 7 GB RAM, Linux), seeded demo data (npm run db:reset), loopback network, no frontend. Reproduce with `npm run measure:latency` in server/ while the API runs. These are single-machine numbers, not a scalability claim.

Measured 2026-12-06T11:21:11.750Z against http://localhost:3001, Node v22.23.5, 200 sequential requests per row after 10 warm-up requests.
| Request | Requests | p50 (ms) | p95 (ms) | max (ms) |
| --- | ---: | ---: | ---: | ---: |
| GET /api/opportunities (list, public) | 200 | 2.8 | 5.2 | 12.1 |
| GET /api/opportunities/:id (one, public) | 200 | 1.7 | 3.7 | 8.9 |
| GET /api/recommendations (volunteer) | 200 | 4.2 | 7.3 | 11.2 |
| GET /api/opportunities/:id/fill-plan (NGO) | 200 | 2.1 | 4.1 | 9.4 |
| Burst: 50 simultaneous GET /api/opportunities | 50 | 141.5 | 150.0 | 150.6 |

Burst wall-clock time: 154 ms for 50 requests.
