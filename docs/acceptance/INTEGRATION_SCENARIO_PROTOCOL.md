# Integration scenario protocol

The integration-1.0.0 catalog defines S01–S20 in backend/tests/integration/scenarios. From backend, run python -m pytest tests/test_original_day23.py to verify the fixed scenario outcomes and API boundaries. The runner uses a fixed fixture seed and timestamps, and an in-process HTTP mock with no external transport.

Fourteen scenarios execute in this driver. S01–S05 and S10 require an isolated PostgreSQL/PostGIS driver and are recorded as blocked. A blocked scenario contributes no pass. Use a disposable database with synthetic fixtures to verify those workflows. Existing development database checks are separate evidence.

The API runner is disabled by default. Set INTEGRATION_ACCEPTANCE_ENABLED=true in the local backend environment to enable the synthetic runner. It persists only completed run evidence and audit metadata after admin confirmation.
