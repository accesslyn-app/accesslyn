Failed to create stream fd: Operation not permitted
Failed to create stream fd: Operation not permitted
Failed to create stream fd: Operation not permitted
# Day 21 remediation acceptance

2026-11-08. Baseline: Day 20 PR #17 merge `05c7102`, plus its handoff follow-up;
local baseline `f3acb29`. Branch `feature/day21-remediation-tracking`.
Tested implementation: local `0219310`, matching GitHub `c8a6433`.
[PR #18](https://github.com/accesslyn-app/accesslyn/pull/18) merged as `08fd043`.
Migration 016 applied successfully after 015. Scoring model demo-1.0.0 unchanged.

## Deliverables

- [x] Exact finalized source feedback/evidence linkage and duplicate prevention.
- [x] Severity, priority, assignment and controlled lifecycle.
- [x] Append-only metadata evidence, events and resolution attempts.
- [x] Independent accepted/rejected follow-up; reopening and resubmission.
- [x] Admin-only API, RLS, filters, pagination and workflow metrics.
- [x] Expo tracker/detail, source explanation, evidence and validation history.
- [x] Protocol, README, API/database/security docs and teammate handoff.
- [ ] Day 21 owner web/Android acceptance pending.

## Actual checks

| Check | Evidence | State |
| --- | --- | --- |
| Finalized source | Day 20 fixture freezes STALE_SNAPSHOT and PROVENANCE_MISSING; unfrozen batch and unrelated code rejected | passed |
| Duplicate prevention | Second feedback/code case returns 409 | passed |
| Versioning | Old assignment version rejected; no overwrite | passed |
| Ownership | Nonowner evidence submission denied | passed |
| Evidence | Required case-owned evidence; malformed/private URL/type/path rejected; empty resolution denied | passed |
| Independence | Resolver cannot validate own attempt; independent rejection reopens, second attempt can be accepted | passed |
| Attempt binding | Old resolution_version rejected; two attempts and two decisions retained | passed |
| Terminal history | Priority mutation rejected after resolution; separate case dismissed with reason | passed |
| Atomicity | Injected event failure rolls back priority/version; next valid version still succeeds | passed |
| Metrics | One resolved/one dismissed, two attempts with rejection then acceptance: resolution 100% (1/1), reopen 100% (1/1), acceptance 50% (1/2); zero denominators null | passed |
| Existing population | Count deltas checked relative to baseline, without assuming shared DB empty | passed |
| RLS/privacy | Community denied cases/evidence/metrics; ordinary clients denied privileged writes; events/evidence/validations cannot be edited/deleted | passed |
| Isolation | Frozen review manifest and original scoring snapshots preserved; no reports/features/publication changed | passed |
| API concurrency | Simultaneous assignment contract gives one success and one 409 using serialized mock upstream | passed |
| Live DB contention | Row/advisory locks reviewed; independent multi-connection load test not run | not_tested |
| UI | Case creation, evidence selection/summary, self-validation hidden, independent confirmation, terminal read-only, conflict handling, community deep links | passed (component tests) |
| Web/Android bundles | Exports completed | passed |
| Owner signed-in browser / physical Android | Await explicit Day 21 acceptance | not_tested |

Synthetic Day 21 fixtures extend a Day 20 finalized review in one rollback-only
transaction. Two fixture cases, resolution attempts, events and validator identities
are synthetic and removed by rollback. No real owner validation was fabricated.

## Regression commands and results

From backend: `python -m pytest -q -p no:cacheprovider`: **179 passed**.
`ruff check app tests` and `ruff format --check app tests`: passed with backend cwd.
From mobile: `npm run typecheck`, `npm run lint`,
`npm test -- --runInBand --testTimeout=30000`: **71 passed**.
Web and Android exports passed. Existing Starlette/httpx deprecation warning remains.

Live database batch reran Day 2, 9, 11, 13, 14, 15, 16, 19 and 21 fixtures; Day 21
includes Day 20 finalization/hash/revision checks. Observed final result:
**Day 21 full security, review and remediation regressions passed**.
All synthetic rows, role changes and triggers rolled back. The Day 19 scoring
matrix and ontology/worker regressions also pass in Python.

## Review and limits

Self-review checked source derivation, case locks/version checks, exact evidence-set
binding, validator separation, terminal-state enforcement, immutable history and
absence of scoring/publication writes. A migration parser error around a CASE
expression was fixed before the migration committed; the full rollback suite passed
with the corrected migration. No unresolved P0/P1 defect found in changed scope.
No independent external PR approval or repository CI result is claimed.

Evidence hashes cover metadata only; a referenced artifact/test result still needs
human inspection. All participants are existing administrators; no new role or
account permission was granted. Two administrators are necessary for independent
closure. A single administrator cannot self-approve. Multi-session DB load testing
and owner platform acceptance remain separate unverified checks.

Day 20 owner acceptance remains pending; no separate confirmation was supplied.
Day 21 owner acceptance remains pending. Deployment and public scoring deferred.
Day 22 direction: remediation analytics, aging/escalation and internal readiness.

## Owner test

Admin dashboard → Remediation tracker. Use a real residual issue in a finalized
review, create/assign a case, start, append a repository evidence reference and
submit. Confirm the owner cannot self-validate. A separate authorized administrator
rejects/accepts the exact attempt. Inspect reopened work, version conflicts,
terminal read-only history and metrics. Repeat on Android when available.
