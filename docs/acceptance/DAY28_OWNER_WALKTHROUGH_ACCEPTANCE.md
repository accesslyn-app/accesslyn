# Day 28 owner walkthrough acceptance

Day 27 baseline `eda4393c961bdaf76d0312e1ebbfdd8046eb75eb` includes PR #26.
This record separates owner observations from engineering evidence. The owner
has yet to supply a signed-in walkthrough on web or physical Android. All
decisions are pending, with platform, tested commit, observed result and
permitted evidence unrecorded until each walkthrough is performed.

| ID | Workflow and expected result | Engineering evidence | Owner decision |
| --- | --- | --- | --- |
| W01 | Sign in, restart, restore session, then sign out and confirm protected UI clears | R01 auth/session/navigation tests and web sign-in guard | Pending |
| W02 | Open map and details, with only visible facilities shown | R02–R03 bounds, radius, visibility and details fixtures | Pending |
| W03 | Validate and submit a report, then confirm private history and retry | R04 API, form and lost-response recovery tests | Pending |
| W04 | Admin reviews and decides with an audit record | R05 moderation and rollback fixtures | Pending |
| W05 | Publish approved fields using explicit confirmation | R06 publication fixture | Pending |
| W06 | Evaluate ontology and inspect advisory worker dry-run | R07–R08 deterministic and dry-run tests | Pending |
| W07 | Preview an internal score using `demo-1.0.0` | R09 scoring tests | Pending |
| W08 | Verify the finalized review evidence hash | R10 immutable evidence fixture | Pending |
| W09 | Validate remediation with an independent administrator | R11 lifecycle fixture | Pending |
| W10 | Create or edit a facility and observe a stale-version conflict | R12 SQL and concurrent edit | Pending |
| W11 | Inspect quality and duplicate findings with their reasons | R13 quality fixture | Pending |
| W12 | Compare, independently approve, apply and verify a correction | R14 reconciliation fixture and concurrent retry | Pending |
| W13 | Evaluate overdue cases and acknowledge one alert | R15 aging, deduplication and concurrent acknowledgment | Pending |
| W14 | Preview, save and reopen readiness with visible pending blockers | R16 preview, stale save and canonical hash | Pending |
| W15 | Perform the complete university presentation from fresh fixtures | R01–R18 automated checks, repeated isolated rehearsal and evidence fallback | Pending |

Use this record for each owner result.

| Field | Record |
| --- | --- |
| Scenario and platform | W01–W15, web or physical Android |
| Date and tested commit | Record the date and full commit SHA |
| Expected and observed result | Describe the behavior seen during the walkthrough |
| Evidence | Link a permitted screenshot or a redacted observation |
| Defect and retest | Link the defect, tested fix SHA and retest result if applicable |
| Owner decision | Accepted, rejected or pending |

## Defect register

| ID | Severity | Observation | Fix and retest |
| --- | --- | --- | --- |
| D28-01 | P2 | Invalid analytics filters displayed report-measurement guidance, and generic conflicts referred to photo slots | Shared errors now describe invalid values or a refreshable conflict. Report forms retain specific wording. App regression covers both responses. |
| P0/P1 product defects | None observed in executed checks | Signed-in owner and physical Android walkthroughs remain untested | Record new findings during W01–W15. |

**Internal readiness remains blocked.** Day 19, Day 20, Day 22, original
Day 23 catch-up, Day 24, Day 25, Day 26, and Day 27 owner gaps stay as
recorded. Day 28 engineering evidence cannot close those decisions.
See the [demonstration guide](../demo/FINAL_UNIVERSITY_DEMONSTRATION_GUIDE.md).

## Day 28 verification

The 89-test app baseline passed. Final app verification passed 91 tests,
TypeScript, Expo lint and web/Android export. The protected web preview exposed
labeled email and password controls, a sign-in heading, and a submit button.
The local API health, CORS preflight and Android manifest returned 200.
The unauthenticated admin preview returned 401. Physical-device layout,
keyboard behavior and signed-in accessibility remain pending.

Two clean PostgreSQL/PostGIS rehearsals produced equivalent fixture and
concurrency outcomes in 4.87 and 5.24 seconds. They rechecked the earlier
isolated scenarios and Day 26 escalation, readiness and access regressions.
The R01–R18 automated evidence and offline fallback files were verified.
The read-only Supabase probe confirmed migration 022, direct facility DML
denial, sampled RLS tables, the private 5 MiB image bucket and its three
Storage policies. No schema or production data writes were required.

All 355 backend tests and Ruff checks passed.

[PR #27](https://github.com/accesslyn-app/accesslyn/pull/27) merged into main at
`d9945326872f9de15035ca00686b7741f44e1b6e`. GitHub reported no Actions runs for the PR. The remote
implementation tree matched the locally tested tree.

On 2026-11-22 the owner confirmed that no W01–W15 walkthrough had been
completed and requested finishing Day 29 before testing. All decisions
remain pending in the Day 29 candidate package.
