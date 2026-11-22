import asyncio
from unittest.mock import AsyncMock

import pytest

from app.ontology.engine import load_assets
from app.verification.assessment import EvidenceSnapshot, compare
from app.workers.verification_worker import process_job

EVIDENCE = {
    "report_id": "00000000-0000-4000-8000-000000000001",
    "facility_id": "00000000-0000-4000-8000-000000000002",
    "report_updated_at": "2026-11-06T12:00:00Z",
    "feature_type": "wheelchair_ramp",
    "status": "pending",
    "is_available": True,
    "measurements": {"width_cm": 100},
}


@pytest.mark.parametrize(
    ("case", "error"),
    [
        ("matching", None),
        ("changed", "stale_evidence"),
        ("missing", "report_ineligible"),
        ("timeout", "timeout"),
        ("invalid", "invalid_evidence"),
        ("unavailable", "backend_unavailable"),
    ],
)
def test_worker_compares_snapshot_and_settles_claim(case, error):
    metadata, catalog = load_assets()
    result = compare(
        EvidenceSnapshot.model_validate(EVIDENCE), metadata.ontology_version, catalog
    )

    class Queue:
        connection_error = ConnectionError
        evidence = AsyncMock(return_value=EVIDENCE)
        settle = AsyncMock(return_value=True)

    queue = Queue()
    job = {"id": "synthetic", "input_fingerprint": result.input_fingerprint}
    if case == "changed":
        job["input_fingerprint"] = "outdated"
    if case == "missing":
        queue.evidence.return_value = None
    if case == "timeout":
        queue.evidence.side_effect = TimeoutError()
    if case == "invalid":
        queue.evidence.return_value = {}
    if case == "unavailable":
        queue.evidence.side_effect = ConnectionError()

    asyncio.run(process_job(queue, job))
    queue.settle.assert_awaited_once_with(
        job,
        None if error else result,
        None if error else EvidenceSnapshot.model_validate(EVIDENCE),
        error,
    )


@pytest.mark.parametrize(
    ("enabled", "age", "expected"),
    [
        (False, 0, "disabled"),
        (True, None, "offline"),
        (True, 44, "online"),
        (True, 45, "stale"),
        (True, 120, "offline"),
    ],
)
def test_operational_health_thresholds(enabled, age, expected):
    from app.api.verification_jobs import health_state

    assert health_state(enabled, age, 45, 120) == expected


@pytest.mark.parametrize("job", [None, {"id": "leased-job", "claim_token": "owned"}])
def test_serverless_runner_claims_at_most_one_and_settles_before_return(job):
    from types import SimpleNamespace
    from unittest.mock import MagicMock, patch

    from app.workers.verification_worker import run_once

    connection = MagicMock()
    connection.__aenter__ = AsyncMock(return_value=connection)
    connection.__aexit__ = AsyncMock(return_value=False)
    queue = MagicMock()
    queue.scalar = AsyncMock(return_value=job)
    process = AsyncMock()
    settings = SimpleNamespace(
        verification_heartbeat_seconds=15, verification_timeout_seconds=60
    )
    with (
        patch("psycopg.AsyncConnection.connect", AsyncMock(return_value=connection)),
        patch("app.workers.verification_worker.Queue", return_value=queue),
        patch("app.workers.verification_worker.record_heartbeats", AsyncMock()),
        patch("app.workers.verification_worker.process_job", process),
    ):
        result = asyncio.run(run_once("private-test-dsn", settings))
    assert queue.scalar.await_count == 1
    if job:
        process.assert_awaited_once_with(queue, job, 60)
        assert result == {"processed": True, "job_id": "leased-job"}
    else:
        process.assert_not_awaited()
        assert result == {"processed": False, "job_id": None}
    connection.__aexit__.assert_awaited_once()
