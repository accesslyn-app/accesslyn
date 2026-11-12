from unittest.mock import patch

import httpx
import pytest
from test_api import api as api  # noqa: PLC0414
from test_reports import create
from test_reports import report_api as report_api  # noqa: PLC0414

from app.integration.scenarios import execute


def test_rehearsal_read_recovers_without_leaking_upstream_detail(api):
    client, _, state, headers = api
    state["facility_status"] = 503
    failed = client.get("/api/v1/facilities", headers=headers)
    assert failed.status_code == 503
    assert "Test street" not in failed.text
    state["facility_status"] = 200
    recovered = client.get("/api/v1/facilities", headers=headers)
    assert recovered.status_code == 200
    assert recovered.json()["data"][0]["name"] == "Test Clinic"


def test_lost_report_response_recovers_with_same_request_uuid(report_api):
    client, _, state, headers = report_api
    send = client.post

    def deliver_then_disconnect(*args, **kwargs):
        result = send(*args, **kwargs)
        assert result.status_code == 201
        raise httpx.ReadError("Synthetic lost response")

    with (
        patch.object(client, "post", side_effect=deliver_then_disconnect),
        pytest.raises(httpx.ReadError),
    ):
        create(client, headers)

    saved = state["row"]["id"]
    retried = create(client, headers)
    assert retried.status_code == 201
    assert retried.json()["id"] == saved
    history = client.get("/api/v1/reports/me", headers=headers).json()
    assert history["count"] == 1


def test_fixed_rehearsal_outcomes_repeat():
    first = execute()
    assert first == execute()
    assert all(row["status"] != "failed" for row in first["results"])
