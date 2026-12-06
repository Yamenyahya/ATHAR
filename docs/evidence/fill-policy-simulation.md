# Sign-up policy simulation (seed 2026, 10,000 events per cell)

## Scenario 1: independent no-shows

| Capacity N | Policy | Fully staffed | Avg missing volunteers | Avg surplus on site | Crowded (>= +15%) | Avg confirmed |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 10 | A  Fixed capacity | 11.1% | 1.97 | 0.00 | 0.0% | 10.0 |
| 10 | B  Flat 20% overbooking | 57.4% | 0.72 | 0.36 | 7.5% | 12.0 |
| 10 | C  Smart Fill (ATHAR, cap 125%) | 57.1% | 0.71 | 0.35 | 7.1% | 12.0 |
| 10 | D  Smart Fill, cap 150% (sensitivity) | 94.3% | 0.08 | 2.12 | 66.2% | 15.0 |
| 20 | A  Fixed capacity | 1.3% | 3.95 | 0.00 | 0.0% | 20.0 |
| 20 | B  Flat 20% overbooking | 47.8% | 1.16 | 0.43 | 3.5% | 24.0 |
| 20 | C  Smart Fill (ATHAR, cap 125%) | 63.7% | 0.72 | 0.81 | 10.3% | 25.0 |
| 20 | D  Smart Fill, cap 150% (sensitivity) | 97.6% | 0.04 | 4.13 | 77.7% | 30.0 |
| 40 | A  Fixed capacity | 0.0% | 7.92 | 0.00 | 0.0% | 40.0 |
| 40 | B  Flat 20% overbooking | 37.9% | 1.95 | 0.49 | 0.2% | 48.0 |
| 40 | C  Smart Fill (ATHAR, cap 125%) | 59.9% | 1.06 | 1.18 | 2.0% | 50.0 |
| 40 | D  Smart Fill, cap 150% (sensitivity) | 99.6% | 0.01 | 8.13 | 81.1% | 59.9 |

## Scenario 2: 15% of events hit by a shared shock (show-up chance x0.7)

| Capacity N | Policy | Fully staffed | Avg missing volunteers | Avg surplus on site | Crowded (>= +15%) | Avg confirmed |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 10 | A  Fixed capacity | 9.5% | 2.33 | 0.00 | 0.0% | 10.0 |
| 10 | B  Flat 20% overbooking | 49.7% | 1.08 | 0.31 | 6.1% | 12.0 |
| 10 | C  Smart Fill (ATHAR, cap 125%) | 48.9% | 1.11 | 0.30 | 6.0% | 12.0 |
| 10 | D  Smart Fill, cap 150% (sensitivity) | 84.8% | 0.33 | 1.84 | 56.5% | 15.0 |
| 20 | A  Fixed capacity | 1.0% | 4.67 | 0.00 | 0.0% | 20.0 |
| 20 | B  Flat 20% overbooking | 40.1% | 1.97 | 0.37 | 3.0% | 24.0 |
| 20 | C  Smart Fill (ATHAR, cap 125%) | 54.1% | 1.54 | 0.68 | 8.6% | 25.0 |
| 20 | D  Smart Fill, cap 150% (sensitivity) | 85.4% | 0.53 | 3.52 | 66.1% | 30.0 |
| 40 | A  Fixed capacity | 0.0% | 9.32 | 0.00 | 0.0% | 40.0 |
| 40 | B  Flat 20% overbooking | 31.9% | 3.64 | 0.42 | 0.2% | 48.0 |
| 40 | C  Smart Fill (ATHAR, cap 125%) | 51.9% | 2.67 | 1.02 | 1.7% | 50.0 |
| 40 | D  Smart Fill, cap 150% (sensitivity) | 85.8% | 0.94 | 6.97 | 69.3% | 60.0 |

