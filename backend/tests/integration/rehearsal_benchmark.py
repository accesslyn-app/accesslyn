"""Measure local ASGI/MockTransport requests and deterministic computation."""

import json
from contextlib import contextmanager
from datetime import UTC, datetime
from statistics import median, quantiles
from time import perf_counter

from test_api import OTHER_ID, api
from test_reconciliation_readiness import fixture, integration_fixture
from test_reports import create, report_api

from app.api.reconciliation_readiness import readiness_value
from app.facilities.quality import evaluate
from app.facilities.reconciliation_analytics import summarize
from app.scoring.readiness import canonical


def measure(operation, action, expected_status=None):
    results = []
    errors = 0
    for index in range(35):
        start = perf_counter()
        result = action()
        elapsed = (perf_counter() - start) * 1000
        if index >= 5:
            if expected_status is None or result.status_code == expected_status:
                results.append(elapsed)
            else:
                errors += 1
    return {
        "operation": operation,
        "requests": 30,
        "errors": errors,
        "p50_ms": round(median(results), 3) if results else None,
        "p95_ms": round(quantiles(results, n=100, method="inclusive")[94], 3)
        if len(results) > 1
        else None,
        "max_ms": round(max(results), 3) if results else None,
    }


def main():
    rows = []
    with contextmanager(api.__wrapped__)() as (client, calls, _, headers):
        for operation, path in (
            ("asgi_authenticated_identity", "/api/v1/auth/me"),
            ("asgi_map_radius", "/api/v1/facilities?lat=40.18&lon=44.51&radius_m=1000"),
            ("asgi_facility_details", f"/api/v1/facilities/{OTHER_ID}"),
        ):
            rows.append(
                measure(
                    operation, lambda path=path: client.get(path, headers=headers), 200
                )
            )
        assert calls
    with contextmanager(report_api.__wrapped__)() as (client, _, state, headers):

        def submit():
            state["row"] = None
            return create(client, headers)

        rows.append(measure("asgi_report_submit", submit, 201))

    facilities = [
        {
            "id": f"synthetic-{i:03d}",
            "name": f"Synthetic clinic {i}",
            "address": f"Demo {i}",
            "latitude": 40.15 + i * 0.0001,
            "longitude": 44.48 + i * 0.0002,
            "description": "Synthetic measurement",
            "category": "clinic",
            "status": "verified",
            "management_version": 1,
        }
        for i in range(150)
    ]
    source = {"facilities": facilities, "fingerprint": "a" * 64}
    rows.append(measure("quality_evaluation_150", lambda: evaluate(source)))
    reconciliation = fixture()
    now = datetime(2026, 11, 12, tzinfo=UTC)
    rows.append(
        measure(
            "analytics_aggregate",
            lambda: summarize(reconciliation, reconciliation["cases"], now),
        )
    )
    inputs = {
        "reconciliation": reconciliation,
        "integration": integration_fixture(),
        "fingerprint": "b" * 64,
    }
    rows.append(
        measure(
            "readiness_generation",
            lambda: canonical(readiness_value(inputs, None, now)),
        )
    )
    print(json.dumps(rows, indent=2))
    if any(row["errors"] for row in rows):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
