# Day 25 reconciliation acceptance

Baseline PR #23 merged at `073119ad07af41acc560f0f32381268a0c4d55e1`.
Baseline reruns passed 298 backend and 84 app tests.

Migration 021 applied to the Accesslyn Supabase project. Live schema verification
confirmed the migration 020 baseline, the service action, RLS on all five tables,
and the revoked direct facility UPDATE privilege. The admin queue, case detail,
proposal review, application, verification, history and metrics are available
through the API and Expo. See the [protocol](../facilities/RECONCILIATION_PROTOCOL.md).

The isolated PostgreSQL 18/PostGIS regression passed case creation, duplicate
prevention, member denial, evidence validation, revision history, self-review
denial, confirmation, stale edits, rollback on audit failure, apply retry, quality
re-evaluation, distinct closure, and immutable admin records. Two database
sessions applying the same approved revision returned the same result after
locking, with one facility update and one application audit event.

## Original Day 23 isolated scenarios

The following were executed against a disposable local PostgreSQL/PostGIS database.
The historical 14-pass, six-blocked report and its scenario driver are preserved.

| Scenario | Day 25 result | Executed check |
| --- | --- | --- |
| S01 | Passed | Day 23 SQL confirmed verified discovery for a community account. |
| S02 | Passed | Day 23 SQL confirmed hidden records excluded from RLS reads and map discovery. |
| S03 | Passed | Day 23 SQL rejected an unconfirmed visible facility update. |
| S04 | Passed | Two simultaneous directory edits produced one write and one version conflict. |
| S05 | Passed | Day 23 SQL retried the creation UUID and returned the existing facility. |
| S10 | Passed | Day 21 SQL rejected self-validation and accepted independent validation of the current resolution. |

## Delivery status

The owner web and physical Android walkthroughs remain pending. Earlier owner
acceptance records stay as recorded. Public deployment and public scoring are
deferred.

Final verification passed 324 backend tests and 86 app tests, Ruff, TypeScript,
and Expo lint. The Expo web and Android exports succeeded. The web smoke check
loaded the protected route and confirmed its sign-in guard. The local preview
also passed the API CORS preflight. The SQL reconciliation fixture ran with
populated immutable score and review history from the Day 20 fixture.

[PR #24](https://github.com/accesslyn-app/accesslyn/pull/24) merged into main at
`c209a57117b9e28f0c4a26f8a60e761204449db2`. The GitHub PR tree matched the tested local commit.
GitHub reported no Actions workflow runs for the PR. Verification used the
local automated suites and Supabase schema check.
