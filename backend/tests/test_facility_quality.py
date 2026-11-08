from copy import deepcopy
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from test_api import OTHER_ID, USER_ID
from test_api import api as api  # noqa: PLC0414

from app.facilities.quality import coordinates, distance, evaluate, normalize


def facility(id=USER_ID, **change):
    return {
        "id": id,
        "name": "Nairi Medical Center",
        "address": "Yerevan 12 Street",
        "description": "Sourced",
        "latitude": 40.18,
        "longitude": 44.51,
        "management_version": 1,
        "status": "pending",
    } | change


def source(*records):
    return {"facilities": list(records), "fingerprint": "a" * 64}


def test_valid_and_normalization():
    assert normalize("  NAIRI—Medical Center! ") == "nairi medical center"
    assert evaluate(source(facility()))["findings"] == []


@pytest.mark.parametrize("value", [None, float("nan"), float("inf"), 91, True])
def test_invalid_coordinates(value):
    assert coordinates(facility(latitude=value)) is None


def test_deterministic_advisories_no_mutation():
    s = source(
        facility(name="test", description="", address="", latitude=0, longitude=0)
    )
    before = deepcopy(s)
    result = evaluate(s)
    assert result == evaluate(s) and s == before
    assert {f["rule_code"] for f in result["findings"]} == {
        "SUSPICIOUS_NAME",
        "INCOMPLETE_METADATA",
        "INCOMPLETE_ADDRESS",
        "SUSPICIOUS_COORDINATES",
    }


@pytest.mark.parametrize(
    "change,code",
    [
        ({"name": " "}, "MISSING_NAME"),
        ({"latitude": None}, "MISSING_COORDINATES"),
        ({"longitude": 181}, "INVALID_COORDINATES"),
    ],
)
def test_legacy_invalid_findings(change, code):
    assert code in {
        f["rule_code"] for f in evaluate(source(facility(**change)))["findings"]
    }


def test_duplicate_canonical_and_distant_identity():
    a, b = facility(), facility(OTHER_ID, name="NAIRI Medical Center!")
    r = evaluate(source(b, a))
    assert r == evaluate(source(a, b))
    f = r["findings"][0]
    assert (
        f["rule_code"] == "EXACT_DUPLICATE"
        and f["facility_id"] < f["candidate_facility_id"]
    )
    assert not evaluate(source(a))["findings"]
    assert not evaluate(source(a, facility(OTHER_ID, latitude=41)))["findings"]
    assert distance((0, 0), (0, 0)) == 0
    assert 24 < distance((0, 0), (0, 0.000225)) < 26


def test_nearby_shared_campus_advisory():
    f = evaluate(
        source(
            facility(),
            facility(OTHER_ID, name="Nairi Medical Centre", latitude=40.1804),
        )
    )["findings"][0]
    assert (
        f["rule_code"] == "POSSIBLE_DUPLICATE"
        and not f["explanation"]["automatic_merge"]
    )


@pytest.mark.parametrize(
    "method,path",
    [
        ("POST", "preview"),
        ("POST", "runs"),
        ("GET", "runs"),
        ("GET", "findings"),
        ("GET", "duplicates"),
        ("GET", "metrics"),
        ("GET", f"findings/{OTHER_ID}"),
        ("POST", f"findings/{OTHER_ID}/dismiss"),
        ("POST", f"findings/{OTHER_ID}/acknowledge"),
        ("POST", f"findings/{OTHER_ID}/reevaluate"),
    ],
)
def test_admin_boundaries(api, method, path):
    client, _calls, _state, headers = api
    assert (
        client.request(method, "/api/v1/admin/facility-quality/" + path).status_code
        == 401
    )
    assert (
        client.request(
            method, "/api/v1/admin/facility-quality/" + path, headers=headers
        ).status_code
        == 403
    )


def test_read_only_preview_and_stale_run(api):
    client, _calls, state, headers = api
    state["role"] = "admin"
    with (
        patch(
            "app.api.facility_quality.source",
            AsyncMock(return_value=source(facility())),
        ),
        patch("app.db.supabase.Supabase.worker_request", AsyncMock()) as write,
    ):
        assert (
            client.post(
                "/api/v1/admin/facility-quality/preview", headers=headers
            ).status_code
            == 200
        )
        body = {
            "input_fingerprint": "0" * 64,
            "request_id": OTHER_ID,
            "confirmed": True,
        }
        assert (
            client.post(
                "/api/v1/admin/facility-quality/runs", headers=headers, json=body
            ).status_code
            == 409
        )
        assert (
            client.post(
                "/api/v1/admin/facility-quality/runs",
                headers=headers,
                json=body | {"confirmed": False},
            ).status_code
            == 422
        )
        write.assert_not_called()


@pytest.mark.parametrize("created,status", [(True, 201), (False, 200)])
def test_run_identity_and_retry_status(api, created, status):
    client, _calls, state, headers = api
    state["role"] = "admin"
    s = source(facility())
    with (
        patch("app.api.facility_quality.source", AsyncMock(return_value=s)),
        patch(
            "app.db.supabase.Supabase.worker_request",
            AsyncMock(
                return_value=httpx.Response(
                    200, json={"created": created, "run": {"id": OTHER_ID}}
                )
            ),
        ) as write,
    ):
        body = {
            "input_fingerprint": evaluate(s)["input_fingerprint"],
            "request_id": OTHER_ID,
            "confirmed": True,
        }
        assert (
            client.post(
                "/api/v1/admin/facility-quality/runs", headers=headers, json=body
            ).status_code
            == status
        )
        assert write.call_args.kwargs["json"]["p_actor"] == USER_ID
        assert write.call_args.kwargs["json"]["p_payload"]["findings"] == []


def test_stale_hydration_and_bounded_filters(api):
    client, _calls, state, headers = api
    state["role"] = "admin"
    f = {
        "id": OTHER_ID,
        "facility_id": USER_ID,
        "candidate_facility_id": None,
        "facility_version": 1,
        "candidate_version": None,
    }
    with (
        patch("app.api.facility_quality.rows", AsyncMock(return_value=[f])),
        patch(
            "app.api.facility_quality.source",
            AsyncMock(return_value=source(facility(management_version=2))),
        ),
    ):
        assert client.get(
            "/api/v1/admin/facility-quality/findings", headers=headers
        ).json()["data"][0]["stale"]
    assert (
        client.get(
            "/api/v1/admin/facility-quality/findings?limit=51", headers=headers
        ).status_code
        == 422
    )


@pytest.mark.parametrize(
    "meters,expected",
    [(24.99, "0_25m"), (25.01, "25_100m"), (99.99, "25_100m"), (100.01, None)],
)
def test_proximity_boundaries(meters, expected):
    import math

    a = facility(latitude=0, longitude=1)
    b = facility(
        OTHER_ID,
        latitude=math.degrees(meters / 6371008.8),
        longitude=1,
        name="Nairi Medical Centre",
    )
    findings = evaluate(source(a, b))["findings"]
    pairs = [f for f in findings if f["candidate_facility_id"]]
    if expected is None:
        assert not pairs
    else:
        assert pairs[0]["explanation"]["proximity_band"] == expected


def test_simultaneous_decision_contract_one_conflict(api):
    import asyncio
    from concurrent.futures import ThreadPoolExecutor
    from threading import Lock

    client, _calls, state, headers = api
    state["role"] = "admin"
    lock = Lock()
    version = 1

    async def upstream(*args, **kwargs):
        nonlocal version
        payload = kwargs["json"]["p_payload"]
        await asyncio.sleep(0)
        with lock:
            if payload["expected_version"] != version:
                return httpx.Response(409, json={})
            version += 1
            return httpx.Response(200, json={"finding_id": OTHER_ID})

    with (
        patch("app.db.supabase.Supabase.worker_request", upstream),
        ThreadPoolExecutor(2) as pool,
    ):
        futures = [
            pool.submit(
                client.post,
                f"/api/v1/admin/facility-quality/findings/{OTHER_ID}/dismiss",
                headers=headers,
                json={
                    "expected_version": 1,
                    "reason": "Synthetic review",
                    "confirmed": True,
                },
            )
            for _ in range(2)
        ]
        assert sorted(f.result().status_code for f in futures) == [200, 409]
