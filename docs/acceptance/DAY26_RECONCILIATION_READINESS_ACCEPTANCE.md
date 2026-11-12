# Day 26 reconciliation and readiness acceptance

Day 25 PR #24 merged at `c209a57117b9e28f0c4a26f8a60e761204449db2`.
The Day 25 baseline included 324 backend tests and 86 app tests. Day 26 adds
administrator analytics, aging, escalation history, correction consistency,
and version 1.1.0 internal readiness reports. Migration 022 adds two RLS
protected tables and extends the existing immutable report table.

The PostgreSQL/PostGIS checks covered escalation boundaries, terminal-case
exclusion, retry deduplication, immutable acknowledgment, source stability,
report hashes, stale input rejection, and administrator-only reads. Two
concurrent acknowledgments produced one saved record and a version conflict
for the competing request. The Day 25 correction lifecycle ran with populated
historical review and score records. S01–S05 and S10 passed again, including a
two-session edit race for S04.

See the [scenario evidence](../../backend/app/integration/reconciliation_scenarios.json)
for D26-01 through D26-16 and the six isolated database outcomes. The earlier
integration driver and its historical reports retain their original results.

Day 25 owner acceptance and the signed-in Day 26 web and physical Android
walkthroughs are pending. Prior unresolved owner gates remain in the assessment.
Public deployment and public scoring remain deferred.

Migration 022 was applied to Accesslyn Supabase. The live probe confirmed both
new tables use RLS, the privileged action is denied to authenticated clients,
direct facility updates remain revoked, and the combined source returns an
object. Supabase Advisor flagged the authenticated SECURITY DEFINER read
wrapper. The function checks the administrator profile before returning
data, and the isolated regression verified community denial.

352 backend tests and 88 app tests passed. Ruff, Expo lint, TypeScript, and
web and Android builds passed. The local web preview showed the sign-in guard,
and the API CORS preflight and Android manifest returned 200.

[PR #25](https://github.com/accesslyn-app/accesslyn/pull/25) merged into main at
`c4361710bdcb94a13e8d8fbe70331b60c1840cd8`. GitHub reported no Actions runs for this PR.
The remote implementation tree matched the verified local tree.
