# Day 29 release candidate decision

**Final internal acceptance is blocked.** The owner confirmed that W01–W15
remain unperformed and asked to finish the engineering package before testing.
Each decision remains pending in the Day 28 register.

The candidate version is `accesslyn-exam-rc1`. It packages the existing
application with a versioned fixture inventory, clean setup runner, evidence
archive tool, exam script, architecture and database diagrams, and an offline
presentation of synthetic scenario outcomes. The recorded backup video follows
the same 18 scenarios. The runtime baseline is
`99f1f4c00b13c7af6aba644ac6c5813f74e5078b`.

| Gate | Decision |
| --- | --- |
| Existing backend and app behavior | 355 backend and 91 app tests passed |
| Isolated database and concurrent operations | Passed in two fresh clusters |
| Evidence integrity | Manifest and archive checksums verified |
| Owner acceptance | All W01–W15 pending |
| Hosted authentication and device walkthrough | Pending |
| Final internal RC | Blocked by mandatory owner gates |
| Deployment | Requires separate authorization |

The prior scoring, publication and reconciliation histories retain their
existing access rules. Day 29 introduced no schema or business API changes.
The isolated fixture runner creates and removes its own synthetic cluster.
SQL-only accounts have no hosted Auth password. Live demonstration requires
authorized test accounts in an Auth/Storage-enabled environment.

The defect register carries D28-01 as fixed. No P0/P1 product defect was
observed in the executed automated scope. The environment register records
the initial read-only npm-cache and temporary-quota failures, their fixes,
and the successful repeat evidence. Physical Android, signed-in screenshots,
and live app video remain pending. Use the offline evidence presentation
when the live environment cannot be reached.

See the [exam setup guide](../exam/EXAM_SETUP_AND_REPRODUCIBILITY.md), the
[manifest](../exam/EXAM_RELEASE_CANDIDATE_MANIFEST.md), and the
[owner walkthrough register](DAY28_OWNER_WALKTHROUGH_ACCEPTANCE.md).

Supabase was initially INACTIVE on 2026-11-22 and was resumed to ACTIVE_HEALTHY.
A live read-only probe then verified migration 022, three sampled RLS tables,
private report-image Storage and revoked direct facility updates. Local isolated
PostgreSQL/PostGIS checks passed.

The tested local baseline maps to GitHub main e059a3161ef874408eec2805e17904e907f89216
with matching source content.

Two fresh source copies completed independent backend and app installations
in 142.13 and 147.55 seconds on the same Ubuntu host. Each passed 355 backend
and 91 app tests. FastAPI health and Expo web returned 200 in each copy.
TypeScript passed after Expo generated routes. These runs establish fresh
workspace reproducibility on this toolchain. A second operating system and
physical Android remain untested.

[PR #28](https://github.com/accesslyn-app/accesslyn/pull/28) merged into main at
`1ae1b5f43922387d34ebd18701968b4b2e088021`. GitHub reported no Actions runs for the PR.
The remote implementation tree matched the local source tree. Owner testing
remains pending.
