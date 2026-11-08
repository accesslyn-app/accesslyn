# Day 19 scoring validation

Date: 2026-11-08. Baseline: Day 18 PR #15, merge `596563b` and subsequent
handoff update on main. Local baseline `a701d64` has the same source content.
Branch: `feature/day19-scoring-validation`. Day 19 delivery commit is recorded
in the canonical development handoff after merge. Tested local implementation
commit: `4cce490`; matching GitHub implementation: `47b6fc2`.
[PR #16](https://github.com/accesslyn-app/accesslyn/pull/16) merged as `aa2054a`.

## Scope and checklist

- [x] Preserve demo-1.0.0, ramp and entrance only, equal weights and 80% threshold.
- [x] Add F01–F12 synthetic expected/actual fixtures and deterministic invariants.
- [x] Add stable reason codes, inclusion flags, contributions and publication refs.
- [x] Extend existing preview/detail APIs and Expo explanation UI.
- [x] Verify legacy history, staleness, idempotency, authorization and privacy.
- [x] Rerun publication, ontology, assessment, worker and authentication regressions.
- [x] Update README, scoring model, API documentation and teammate handoff.
- [ ] Owner Day 19 web/Android acceptance (pending).

No migration is needed. Explanations are derived at read time from original stored
components and inputs; they are not persisted into or hashed with scoring results.
The scoring engine and model files are unchanged from Day 18. Historical numeric
values are not recalculated. An unknown historical model receives no inferred
threshold. New models remain unsupported for saving until explicitly implemented.

## Synthetic matrix: expected and actual

Fixtures: `backend/tests/fixtures/day19_scoring.json`. They contain no real reports.
Unknown means present category with missing measurements except F09, whose
published presence is false. F10 supplies contradictory duplicate ramp records.

| ID | Case | Expected score / coverage | Actual | State |
| --- | --- | --- | --- | --- |
| F01 | pass / pass | 100 / 100% | 100 / 100% | passed |
| F02 | pass / fail | 50 / 100% | 50 / 100% | passed |
| F03 | fail / pass | 50 / 100% | 50 / 100% | passed |
| F04 | fail / fail | 0 / 100% | 0 / 100% | passed |
| F05 | pass / unknown | null / 50% | null / 50% | passed |
| F06 | unknown / unknown | null / 0% | null / 0% | passed |
| F07 | unsupported mandatory ramp rule / pass | null / 50% | null / 50% | passed |
| F08 | invalid width / pass | null / 50% | null / 50% | passed |
| F09 | unresolved applicability / pass | null / 50% | null / 50% | passed |
| F10 | contradictory duplicate categories | validation rejection | ValidationError | passed |
| F11 | same as F01 | same score and hash | same score and hash | passed |
| F12 | changed ramp measurement, still passes | 100 / 100%, different hash | as expected | passed |

F07 uses a synthetic unavailable catalog entry, not a production model change.
F09 is not treated as legally inapplicable: it stays in the coverage denominator
and suppresses the score. F10 cannot double-count; at the API boundary malformed
evidence yields a controlled unavailable response, not a misleading score.

## Evidence and results

| Area | Check | Result |
| --- | --- | --- |
| Formula | Four binary combinations; two-category threshold; decimal half-up rounding | passed |
| Invariants | 125 width/slope/door combinations; bounds, reorder stability, unknown coverage | passed |
| Fingerprints | Evidence, provenance, ontology/catalog/model version changes | passed |
| Explanations | Stable reason codes; eligibility, denominator, original inputs | passed |
| API | Preview → save → reuse → history → detail; 401/403/404/409/422; pagination | passed (mock Supabase transport) |
| Concurrent API calls | Two simultaneous requests, one upstream snapshot, 201/200 | passed (serialized mock upstream) |
| Database | RLS, direct-write denial, immutable results, idempotency, changed source | passed (live rollback fixtures) |
| Database contention | Independent concurrent PostgreSQL transactions/load test | not_tested; no load test against shared database |
| Privacy | Published-field allowlist; no photos/reports/confidence/secrets in response | passed |
| Navigation | Community denied admin scoring routes | passed (component tests) |
| Expo UI | Unknown and zero distinct; explanation inclusion/exclusion; stale history | passed (component tests) |
| Web/Android packaging | Both exports | passed |
| Physical Android Day 19 flow | Owner testing | not_tested |
| Signed-in browser Day 19 flow | Owner testing | not_tested |

The existing database save function takes publication advisory locks before
reading/checking/inserting the snapshot, and has a unique facility/model/hash key.
This was reviewed for serialization; the mocked concurrent API test does not
claim to prove multi-session PostgreSQL contention behavior.

Commands: from backend, `python -m pytest -q -p no:cacheprovider` (148 passed),
`ruff check app tests`, `ruff format --check app tests`; from mobile,
`npm run typecheck`, `npm run lint`, `npm test -- --runInBand --testTimeout=30000`
(53 passed), and `npx expo export --platform web` / `--platform android`.
Backend tests emit one existing Starlette/httpx deprecation warning.

Live SQL Editor batch ran the repository Day 2, 9, 11, 13, 14, 15, 16 and 19
fixtures. Final result: **Day 19 full security and scoring regressions passed**.
All synthetic rows and temporary role memberships were rolled back. Day 19
includes Day 18 scoring assertions. Ontology and worker Python regressions are
included in the backend suite. No schema or real publication was changed.

## Defects and review

| Severity | Finding | Resolution |
| --- | --- | --- |
| P2 | Day 2 test assumed the entire database still had exactly eight tables | Check the original eight named core tables instead |
| P2 | Day 18 preview fixture assumed no real score snapshots existed | Scope assertion to synthetic facility |
| P2 | Scoring lacked explicit inclusion/denominator and stable reason codes | Add read-only explanation schema 1.0.0 and UI |

No unresolved P0/P1 defect was found in the changed scope. Self-review checked
that no public endpoint, model change, credential, new dependency, migration,
moderation/publication write or worker behavior change was introduced. There are
no repository CI workflow files or configured independent review results to claim.

## Acceptance boundaries and owner steps

Day 17: owner reported the checklist worked; no independent formal full-platform
E2E acceptance report has been supplied. This remains a separate documented gate,
not an assertion that all platform-specific flows were independently tested.
Day 18: owner reported the app worked after its local API was restarted.
Day 19: owner acceptance pending. Deployment stays deferred.

1. Open the current preview and sign in as an administrator.
2. Dashboard → Internal accessibility scoring → choose a facility.
3. Inspect Why this score?, the threshold, category inclusion, denominator and rules.
4. Sparse published data should show Unavailable, with an explanation and coverage.
5. Save twice: the second request should reuse the snapshot. Open historical detail.
6. After an authorized publication changes evidence, refresh and check the old
   snapshot's stale warning and original values. Do not change real data just to test.
7. Repeat on Android on the same Wi-Fi, and check community accounts cannot open
   admin scoring. Record platform-specific results separately.

Day 20 direction: controlled scoring-quality review with reviewer feedback and
versioned evidence; public release remains deferred.
