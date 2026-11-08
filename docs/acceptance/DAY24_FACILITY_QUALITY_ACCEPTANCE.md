# Day 24 facility data quality acceptance

2026-11-09. Scope obtained from Project: facility metadata checks, duplicate candidates,
controlled correction/review and re-evaluation. Day 23 baseline PR #21 merge 2c3626d,
plus delivery docs local 6957ea8. Day 23 owner acceptance confirmed (everything is perfect).
Migration 019 applied after 018. Policy facility-quality-1.0.0.

## Completed work

Versioned deterministic metadata/coordinate checks, Unicode normalization and bounded
Haversine duplicate comparison. Full directory capped at 200, including hidden records
for admins only. Read-only preview; explicit recording with UUID/fingerprint retry
protection. Admin findings/runs/duplicates/metrics; severity/status filters and bounded
pagination. Frozen versions/explanations, derived stale warning, versioned acknowledgment
and confirmed dismissal, explicit re-evaluation with append-only replacement links.
Three protected Expo routes, side-by-side current facility comparison, exact Day 23
editor deep links, rule explanations, loading/empty/error/conflict states.
No automatic merge, deletion, report transfer, facility mutation or publication.
Policies, README, API/database/security docs and teammate handoff updated.

## Verification

Baseline 232 backend and 78 app tests passed before Day 24. Final totals below.
84 app tests passed (original 78 plus three component and three admin route checks).
TypeScript and Expo lint passed. Web and Android exports completed to
/tmp/accesslyn-day24-final. Ruff check and formatting passed.
Live rollback-only SQL returned `Day24 quality lifecycle and security checks passed`.
This verifies one completed run, idempotent retry, stale source rejection, member
denial, direct facility DML denial, acknowledge/dismiss/version conflict, immutable
review-event history, explicit Day 23 correction followed by supersession, reversed
pair rejection, hidden-row RLS and unchanged score/review record counts. No synthetic
user/facility/run or role change was retained. Schema contains no quality write path
to scoring, publication or private reports/images.

Python matrix covers finite/range/null coordinates, legacy missing name/location,
optional metadata warnings, placeholder and (0,0) advisory, normalized exact matches,
nearby spelling variations/shared campuses, distant same-name exclusion, canonical
pairs, no self-pair generation, determinism/no input mutation, and 25/100m boundaries.
API matrix covers admin/JWT denial, read-only preview, stale fingerprint and confirmation,
server-derived identity/results, 201 new/200 retry response and bounded filters.
Concurrent API decision test uses serialized mock upstream to assert one success and
one 409. Live multi-session database contention/load testing is not claimed.
UI tests cover readable stale/explanation display, explicit dismissal reason and
confirmation, superseded read-only state and community deep-link denial. Day 23
create/edit/public-change confirmation tests remain in the full regression suite.

## Limits and owner acceptance

Thresholds and address-number heuristic are demonstration defaults; false positives
for shared campuses/unnumbered addresses and language variants need human review.
Historical metrics count findings, not distinct current facility defects. No geocoder,
external identity lookup or merge capability. Same-input re-evaluation preserves status;
new source creates a new run and supersedes only the targeted historical finding.
200-record full-directory cap and process-local throttle are documented scaling limits.
Synchronous failures roll back, not durable failed-run records. No external PR approval
or repository CI claim. Signed-in browser and physical Android acceptance remain owner
checks; automated UI/API and live SQL checks do not substitute for owner acceptance.
Day 20/22 acceptance not separately confirmed. Day 21/23 confirmed. Day 24 pending.
Scoring demo-1.0.0 unchanged; deployment and public scoring remain deferred.

## Owner test

Admin Overview → Facility data quality. Preview, inspect counts, confirm recording.
Review metadata findings and duplicate side-by-side candidates; acknowledge or confirm
a false-positive dismissal with reason. Open correction link, edit through Day 23
review/confirmation, then return and refresh to see stale state. Preview and confirm
re-evaluation; inspect supersession/replacement run and append-only events. Refresh
community map to confirm quality actions alone did not change visibility. Avoid adding
fabricated public facilities merely to generate duplicates; use controlled local fixtures.

Final backend total: 263 passed, including proximity boundary and concurrent API decision checks. Stale facility decisions are rejected until re-evaluation.

Final guarded-decision rerun passed: 84 app tests, TypeScript/lint, and web/Android exports to /tmp/accesslyn-day24-verified. Live SQL rerun rejects stale-facility review decisions and passed. HTTP preview http://localhost:8094 and API 8016 health returned 200; signed-in browser/physical Android remains owner acceptance.

Day 24 delivery: [PR #22](https://github.com/accesslyn-app/accesslyn/pull/22)
merged as acca9e604cccea88c1f6f758990cb2dd8fb4b157. Tested local 4b1d816
matches remote 0302ba6 source tree. Owner acceptance remains pending.
