# Accesslyn end-to-end demonstration

Protocol `demo-rehearsal-1.0.0`. Run live write steps only with a disposable
test project containing synthetic users and data. Use one community account
and two existing test administrators for independent reviews. Store login
credentials in the test environment. The SQL harness creates synthetic auth
records for policy tests, with no passwords or hosted login credentials.

From the repository root, run `bash database/tests/rehearsal/run.sh` with
PostgreSQL 18/PostGIS and the PostgreSQL binaries on PATH. `PG_BIN` and
`PG_SHARE` can point at an unpacked local distribution. The runner creates
its own socket-only cluster, applies the repository migrations, runs the
rollback fixtures, seeds 150 clinics and 30 reports, and removes the cluster
at exit. Re-run the command for a clean rehearsal. Run the backend and Expo
regression suites separately. A live browser walkthrough requires a separate
synthetic Supabase environment with its own Auth and Storage services.

| ID | Owner walkthrough | Expected result |
| --- | --- | --- |
| R01 | Register and confirm a synthetic account, sign in, navigate away and return | Session and role navigation are correct |
| R02 | Open the map and pan or search near the fixture area | Only eligible markers appear |
| R03 | Open a visible clinic | Correct directory details and accessibility fields |
| R04 | Submit a ramp report and open My Reports | Private pending report and visible validation on incomplete input |
| R05 | Use the admin queue to review the report | Confirmation and audited decision |
| R06 | Preview publication and confirm the allowed fields | Only approved fields appear in the public directory |
| R07 | Run an ontology evaluation | Deterministic rule result |
| R08 | Open Verification automation | Advisory dry-run status |
| R09 | Preview an internal score | Model `demo-1.0.0` and appropriate coverage |
| R10 | Finalize a scoring-quality review | Evidence history and SHA-256 available |
| R11 | Assign, submit and validate remediation with a second admin | Independent review and reopen path |
| R12 | Edit a synthetic facility in two sessions | Stale edit surfaces a conflict, retry retains one record |
| R13 | Evaluate directory quality and inspect a duplicate | Explainable finding with provenance |
| R14 | Propose, independently approve, apply and verify correction | Audited before/after result and quality re-evaluation |
| R15 | Evaluate overdue cases and acknowledge an alert | One event per threshold and durable acknowledgment |
| R16 | Preview, save and reopen demonstration readiness | Pending owner blockers and immutable provenance |
| R17 | Try an admin route as a community account | Access denied |
| R18 | Reset synthetic fixtures and repeat | Equivalent outcomes |

Repeat core navigation, forms, confirmation, history and errors on web and
physical Android. During a read, disconnect briefly, restore the connection,
and use the displayed retry control. Check narrow layouts, loading and empty
states, focus and scrolling. For each step, record scenario ID, platform,
expected and actual result, permitted evidence, defect ID, owner decision,
date and commit. All owner decisions start pending.

If the live test environment is unavailable, walk through the recorded
synthetic outcomes, screenshots from authorized test sessions if available,
and local web sign-in guard. Keep live authentication and owner acceptance
pending until actually observed.
