# Integration scenario protocol

The integration-1.0.0 catalog defines S01–S20 in backend/tests/integration/scenarios. From backend, run python -m pytest tests/test_original_day23.py to verify the fixed scenario outcomes and API boundaries. The runner uses a fixed fixture seed and timestamps, and an in-process HTTP mock with no external transport.

Fourteen scenarios execute in this driver. S01–S05 and S10 require an isolated PostgreSQL/PostGIS driver and are recorded as blocked. A blocked scenario contributes no pass. Use a disposable database with synthetic fixtures to verify those workflows. Existing development database checks are separate evidence.

The API runner is disabled by default. Set INTEGRATION_ACCEPTANCE_ENABLED=true in the local backend environment to enable the synthetic runner. It persists only completed run evidence and audit metadata after admin confirmation.

Day 25 executed S01–S05 and S10 as separate isolated PostgreSQL/PostGIS checks.
See the [Day 25 acceptance record](DAY25_RECONCILIATION_ACCEPTANCE.md) for their
individual outcomes. The original report retains the blocked results from its
original driver. The Day 25 reconciliation regression additionally compares
historical scoring, review, report, and publication records across a correction.

Day 26 adds the [reconciliation regression manifest](../../backend/app/integration/reconciliation_scenarios.json).
Run the backend reconciliation-readiness tests and the rollback-only Day 25
and Day 26 SQL fixtures in an isolated Postgres/PostGIS database. For the Day 25
historical evidence check, run the Day 20 fixture through the statement before
its rollback, then run the Day 25 fixture in the same transaction.

Day 27 adds the [demo rehearsal manifest](../../backend/tests/integration/scenarios/demo-rehearsal-1.0.0.json).
The [rehearsal protocol](../demo/END_TO_END_DEMONSTRATION_SCRIPT.md) documents
fixture reset, expected outcomes and owner evidence.
