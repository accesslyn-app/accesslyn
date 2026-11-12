# Day 27 rehearsal acceptance

Baseline GitHub main `5238a7a4270b75f9d37482fee49db620b0ecb2e2`
includes PR #25. Supabase verified migration 022, both escalation RLS
policies' table protections, and denied direct service facility updates.
Day 27 required no new migration or business endpoint.

Baseline reruns passed 352 backend and 88 app tests. Final runs passed 355
backend and 89 app tests, Ruff, Expo lint and TypeScript. PostgreSQL
rehearsals ran twice in fresh clusters. All six previous isolated scenarios
and the 16 Day 26 scenarios passed their corresponding fixtures. Original
integration records retain their original results. The web and Android
exports and local preview checks passed. Physical device testing is pending.

R01–R18 automated component and integration outcomes are listed in the
[rehearsal manifest](../../backend/tests/integration/scenarios/demo-rehearsal-1.0.0.json).
The run used isolated SQL and mocked upstream responses. The signed-in
end-to-end owner rehearsal remains pending for every scenario.

## Acceptance and defect register

| Item | Status | Evidence or remaining check |
| --- | --- | --- |
| Day 19 and Day 20 | Pending owner acceptance | Scoring and scoring-quality walkthrough |
| Day 22 and original Day 23 catch-up | Pending owner acceptance | Internal readiness and integration walkthrough |
| Day 24 | Pending owner acceptance | Facility quality workflow |
| Day 25 | Pending owner acceptance | Independent review, application and verification |
| Day 26 | Pending owner acceptance | Analytics, escalation and readiness report |
| Day 27 | Pending owner acceptance | Signed-in web and physical Android walkthrough |
| Hosted authentication latency | Not tested | Local identity timing used mock Auth |
| Confirmed P0/P1 product defects | None observed | Limited to the executed scope |

**Internal release readiness is blocked** by outstanding owner walkthroughs.
Earlier acceptance decisions and immutable records are preserved. See the
[demonstration script](../demo/END_TO_END_DEMONSTRATION_SCRIPT.md) for owner
steps and the [performance record](../performance/DAY27_PERFORMANCE_RELIABILITY.md)
for sample sizes, timing results, and recovery evidence.

[PR #26](https://github.com/accesslyn-app/accesslyn/pull/26) merged into main at
`93180c19ac330a48d332138a4cd48bdfbabd1d6e`. GitHub reported no Actions runs for the PR.
The reviewed remote tree matched the tested local tree.

Day 28 reran the isolated rehearsal and opened the
[W01–W15 walkthrough register](DAY28_OWNER_WALKTHROUGH_ACCEPTANCE.md).
Day 27 owner decisions remain pending.
