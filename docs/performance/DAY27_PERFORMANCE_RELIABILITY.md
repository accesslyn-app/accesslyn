# Day 27 performance and reliability

Measured on Linux x86-64, Intel Core i7-12700H, PostgreSQL 18.6/PostGIS 3.6.2,
and Python 3.14. PostgreSQL used a private Unix socket and 150 seeded clinics
(120 visible), 30 pending reports, plus the isolated reconciliation fixtures.
Each operation used five warmups and 30 sequential samples. Writes were
rolled back per sample. Percentiles use linear interpolation over successful
samples. ASGI requests use FastAPI TestClient with a fixed mock upstream.
The authenticated identity workload measures session validation and routing.
Hosted credential login and confirmation-email latency were not measured.

| Workload | Requests | p50 ms | p95 ms | Max ms | Errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| analytics_source | 30 | 0.361 | 0.411 | 0.420 | 0% |
| directory_update | 30 | 0.209 | 0.297 | 0.397 | 0% |
| facility_details | 30 | 0.060 | 0.065 | 0.151 | 0% |
| map_bounds | 30 | 0.317 | 0.380 | 0.449 | 0% |
| map_radius | 30 | 0.328 | 0.407 | 0.542 | 0% |
| moderation | 30 | 0.113 | 0.144 | 0.241 | 0% |
| readiness_source | 30 | 13.844 | 14.366 | 14.625 | 0% |
| reconciliation_apply | 30 | 0.540 | 0.650 | 0.704 | 0% |
| reconciliation_approval | 30 | 0.264 | 0.391 | 0.815 | 0% |
| report_insert | 30 | 0.185 | 0.268 | 0.324 | 0% |
| asgi_authenticated_identity | 30 | 7.948 | 9.925 | 10.200 | 0% |
| asgi_map_radius | 30 | 7.569 | 10.477 | 13.200 | 0% |
| asgi_facility_details | 30 | 8.249 | 10.660 | 10.997 | 0% |
| asgi_report_submit | 30 | 9.742 | 13.125 | 37.913 | 0% |
| quality_evaluation_150 | 30 | 262.748 | 265.600 | 293.104 | 0% |
| analytics_aggregate | 30 | 0.015 | 0.016 | 0.021 | 0% |
| readiness_generation | 30 | 0.442 | 0.496 | 0.507 | 0% |

All 510 measured requests and computations completed without errors. Local
ASGI reads were below the 500 ms demonstration budget. The radius and bounds
components were below 1,000 ms. Local database write components were below
1,500 ms and analytics/readiness computation and data retrieval were below
2,000 ms. Database rows are server-side statement timing, and ASGI rows omit
hosted network and upstream service latency. These measurements do not
establish production or end-to-end mobile performance.

## Recovery checks

| Case | Observed outcome |
| --- | --- |
| Offline read and backend 503 | Safe error, then explicit retry succeeds |
| Lost report response | Same request UUID returns the committed report |
| Simultaneous directory edits | One winner and one PT409 |
| Simultaneous correction apply | Identical receipts, one update and audit |
| Simultaneous acknowledgment | One immutable record and one PT409 |
| Audit persistence failure | Moderation, publication and correction fixtures rolled back |
| Invalid token and community admin access | 401 and 403 |
| Stale readiness report | 409, and no write |
| Escalation re-evaluation | No duplicate rows |
| Review evidence hash mismatch | Readiness flags invalid evidence |

Reproduce the database checks with `bash database/tests/rehearsal/run.sh`.
From the backend directory run
`PYTHONPATH=.:tests python tests/integration/rehearsal_benchmark.py` inside the
backend development environment for ASGI and compute measurements.
