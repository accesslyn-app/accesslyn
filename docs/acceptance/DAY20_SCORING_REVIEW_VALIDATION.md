# Day 20 scoring review validation

Date: 2026-11-08. Baseline Day 19 PR #16 (`aa2054a` merge plus documentation
follow-up); local baseline `989957a`. Branch `feature/day20-scoring-quality-review`.
Tested implementation: local `1bc2954`, matching GitHub `7c97a00`.
[PR #17](https://github.com/accesslyn-app/accesslyn/pull/17) merged as `05c7102`.

## Deliverables

- [x] Reproducible representative sampling and recorded unavailable strata.
- [x] Administrator review batches, assignments and lifecycle including cancellation.
- [x] Structured judgments, issue codes and append-only revisions.
- [x] Quality metrics using latest item revisions and explicit uncertain counts.
- [x] Atomic finalization, canonical manifest and SHA-256 integrity constraint.
- [x] RLS, JWT, assignment authorization, audit and rate limits.
- [x] Expo dashboard, item review, comparisons and read-only evidence.
- [x] Protocol, API/database/security docs, README and teammate handoff.
- [ ] Owner Day 20 web/Android acceptance pending.

Model demo-1.0.0 remains unchanged: ramp/entrance, equal weights, 80% threshold.
Protocol review-1.0.0; migration 015 applied to the shared Supabase project.
No review action publishes or changes score snapshots, reports, features or ratings.

## Test evidence

| Area | Actual evidence | State |
| --- | --- | --- |
| Sampling | Fixed seed and reversed input order give identical sample/manifest; duplicate IDs rejected; missing strata explicit | passed |
| Representative scenarios | Day 19 matrix supplies 11 evaluable synthetic scenarios, with F10 contradictory duplicate rejected; SQL uses two explicitly synthetic snapshots and seed fixture-20 | passed |
| Feedback | Enum/code/comment validation; forged reviewer rejected; JWT actor used; stale revision 409; original revisions retained | passed |
| Metrics | One reviewed of two assigned → 50%; final two reviewed, one correct/one uncertain → correctness 100%, uncertain 1; explanation issues 50%, coverage issues 0%, coverage uncertain 1 | passed |
| Latest revisions | Initial incorrect judgment superseded by correct; previous feedback preserved and not double-counted | passed |
| Finalization | Missing reviews and completed reviews with blocking issue rejected; repeat and post-final feedback 409; cancelled finalization 409 | passed |
| Evidence failure | Injected BEFORE INSERT failure leaves batch in_review and no evidence | passed |
| Hash integrity | Finalized synthetic manifest hash recomputed from canonical UTF-8 bytes and matched | passed |
| RLS | Community denied review reads; unassigned admin denied item; direct evidence mutation/deletion denied; privileged RPC unavailable to client | passed |
| Isolation | Two source snapshots preserved; no report, public feature or rating created by review workflow | passed |
| Concurrent API requests | Serialized mock upstream produces one success and one 409 finalization response | passed |
| Multi-session database contention | Batch row locking and unique constraint reviewed; no live two-connection load test | not_tested |
| UI | Create, feedback comment rule, revision payload/conflict, incomplete finalization, confirmation, finalized read-only hash and community deep-link guards | passed (component tests) |
| Web / Android exports | Both bundle exports succeeded | passed |
| Day 20 owner device/signed-in browser flow | Await owner confirmation | not_tested |

All database synthetic rows, test users, probes and temporary role changes rolled
back. No real reviewer approvals were fabricated or persisted. Missing live sample
strata are unavailable; synthetic software validation is not real-world accuracy.

## Regression commands

From backend: `python -m pytest -q -p no:cacheprovider`: **162 passed**.
`ruff check app tests` and `ruff format --check app tests` use backend as cwd.
From mobile: `npm run typecheck`, `npm run lint`,
`npm test -- --runInBand --testTimeout=30000`: **62 passed**.
`npx expo export --platform web` and `--platform android` succeeded.
The existing Starlette/httpx deprecation warning remains nonblocking.

Live SQL batch ran Day 2, 9, 11, 13, 14, 15, 16, 19 (including Day 18 scoring), and
20 fixtures. Observed final result: **Day 20 complete security, scoring and review
regressions passed**. Ontology, verification and worker regressions are also in the
Python suite. No repository CI workflows or external reviewer approvals are claimed.

## Review and limitations

Self-review checked actor derivation, item RLS, batch locks, latest-revision metrics,
immutable source references, hash constraints and transaction rollback. No unresolved
P0/P1 issue found in changed scope. Initial protocol uses one assigned administrator
per item, permits self-review and makes no independent inter-rater accuracy claim.
Population is bounded to 200 persisted snapshots; a batch selects at most 20. Item
history displays latest 100 revisions while all are retained in the database.

Day 19 owner acceptance: owner reported “everything is fine”; platform-specific
physical Android and independent full E2E coverage were not separately stated.
Day 17 remains owner-reported rather than an independent formal acceptance report.
Day 20 owner acceptance is pending. Public scoring and deployment remain deferred.

## Owner check

Admin dashboard → Scoring quality reviews. Save a score first if needed. Create a
batch, inspect sample strata, Assign to me, Start review, inspect each assigned item,
submit judgments, resolve blocking feedback, then Finalize validation evidence.
Check the hash and read-only state. Use a new batch for corrections or comparison.
Test the same flow on Android and ensure a community account cannot open the routes.

Day 21 direction: controlled remediation tracking with ownership, priority,
resolution evidence and follow-up validation, preserving the scoring/public-data boundaries.
