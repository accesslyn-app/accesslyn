from copy import deepcopy
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from test_api import USER_ID
from test_api import api as api  # noqa: PLC0414

from app.scoring.readiness import (
    POLICY,
    THRESHOLDS,
    age_case,
    analytics,
    digest,
    readiness,
)

NOW = datetime(2026, 11, 9, 12, tzinfo=UTC)


def source():
    return {
        "fingerprint": "a" * 64,
        "cases": [],
        "events": [],
        "attempts": [],
        "validations": [],
        "review_evidence": [
            {
                "id": "review",
                "canonical_manifest": "{}",
                "manifest": {},
                "manifest_sha256": digest({}),
            }
        ],
        "escalations": [],
        "acknowledgments": [],
    }


def case(priority="p2", hours=0, status="open"):
    return {
        "id": USER_ID,
        "created_at": (NOW - timedelta(hours=hours)).isoformat(),
        "status": status,
        "priority": priority,
        "owner_id": None,
    }


def passed():
    return {
        **{
            k: {"status": "passed"}
            for k in (
                "test_health",
                "security",
                "remediation_integrity",
                "data_boundaries",
            )
        },
        "day20": {"status": "accepted"},
        "day21": {"status": "accepted"},
    }


@pytest.mark.parametrize("priority", list(THRESHOLDS))
@pytest.mark.parametrize(
    "boundary,delta,expected",
    [(0, -0.001, "none"), (0, 0, "warning"), (1, 0, "critical")],
)
def test_threshold_boundaries(priority, boundary, delta, expected):
    assert (
        age_case(case(priority, THRESHOLDS[priority][boundary] + delta), [], NOW)[
            "level"
        ]
        == expected
    )


@pytest.mark.parametrize("status", ["resolved", "dismissed"])
def test_terminal_aging(status):
    assert age_case(case("p0", 999, status), [], NOW)["level"] == "not_applicable"


def test_reopen_cycle_and_assignment_do_not_reset_age():
    c = case("p1", 100, "reopened")
    events = [
        {
            "id": "reopen",
            "case_id": USER_ID,
            "previous_status": "ready_for_validation",
            "new_status": "reopened",
            "created_at": (NOW - timedelta(hours=2)).isoformat(),
        },
        {
            "id": "assign",
            "case_id": USER_ID,
            "previous_status": "reopened",
            "new_status": "reopened",
            "created_at": (NOW - timedelta(hours=1)).isoformat(),
        },
    ]
    r = age_case(c, events, NOW)
    assert (r["cycle"], r["age_hours"], r["state_age_hours"], r["level"]) == (
        "reopen",
        100,
        2,
        "critical",
    )


def test_utc_dst_elapsed_time():
    c = case()
    c["created_at"] = "2026-11-01T01:30:00-04:00"
    assert (
        age_case(c, [], datetime.fromisoformat("2026-11-01T01:30:00-05:00"))[
            "age_hours"
        ]
        == 1
    )


def test_empty_metrics_no_false_zero_and_distinct_reopen_cases():
    s = source()
    r = analytics(s, NOW)
    assert r["overdue"]["percent"] is None and r["mean_resolution_hours"] is None
    s["cases"] = [case("p2", 100)]
    s["attempts"] = [{"case_id": USER_ID}] * 2
    s["validations"] = [{"case_id": USER_ID, "decision": "rejected"}] * 2
    r = analytics(s, NOW)
    assert r["reopen"] == {"numerator": 1, "denominator": 1, "percent": 100}
    assert r["overdue"]["percent"] == 100


def test_ready_determinism_and_provenance_changes():
    s = source()
    r = readiness(s, analytics(s, NOW), passed())
    assert r["status"] == "ready_for_internal_review"
    assert not r["deployment_allowed"] and not r["public_scoring_allowed"]
    assert (
        r["input_fingerprint"]
        == readiness(deepcopy(s), analytics(s, NOW + timedelta(seconds=1)), passed())[
            "input_fingerprint"
        ]
    )
    s["fingerprint"] = "b" * 64
    assert (
        r["input_fingerprint"]
        != readiness(s, analytics(s, NOW), passed())["input_fingerprint"]
    )


@pytest.mark.parametrize(
    "gate",
    [
        "day20",
        "day21",
        "security",
        "test_health",
        "data_boundaries",
        "remediation_integrity",
    ],
)
def test_required_evidence_fail_closed(gate):
    s = source()
    a = passed()
    a[gate] = {"status": "pending"}
    assert readiness(s, analytics(s, NOW), a)["status"] == "blocked"


def test_integrity_missing_p0_overdue_and_acknowledgment():
    s = source()
    s["review_evidence"] = []
    assert readiness(s, analytics(s, NOW), passed())["status"] == "blocked"
    s = source()
    s["cases"] = [case("p0")]
    assert readiness(s, analytics(s, NOW), passed())["status"] == "blocked"
    s["cases"] = [case("p2", 100)]
    assert readiness(s, analytics(s, NOW), passed())["status"] == "needs_attention"
    s["cases"] = [case("p2", 200)]
    assert readiness(s, analytics(s, NOW), passed())["status"] == "blocked"
    s["escalations"] = [
        {
            "id": "event",
            "case_id": USER_ID,
            "level": "critical",
            "cycle": "initial",
            "policy_version": POLICY,
        }
    ]
    s["acknowledgments"] = [{"event_id": "event"}]
    assert readiness(s, analytics(s, NOW), passed())["status"] == "needs_attention"


@pytest.mark.parametrize(
    "path",
    [
        "remediations/analytics",
        "remediations/escalations",
        "readiness/preview",
        "readiness/snapshots",
    ],
)
def test_admin_read_boundaries(api, path):
    client, _calls, _state, headers = api
    assert client.get("/api/v1/admin/" + path).status_code == 401
    assert client.get("/api/v1/admin/" + path, headers=headers).status_code == 403


def test_preview_is_read_only_and_stale_snapshot_denied(api):
    client, _calls, state, headers = api
    state["role"] = "admin"
    with (
        patch("app.api.readiness.source_data", AsyncMock(return_value=source())),
        patch("app.db.supabase.Supabase.worker_request", AsyncMock()) as write,
    ):
        r = client.get("/api/v1/admin/readiness/preview", headers=headers)
        assert r.status_code == 200 and r.json()["status"] == "blocked"
        assert (
            client.post(
                "/api/v1/admin/readiness/snapshots",
                headers=headers,
                json={"input_fingerprint": "0" * 64},
            ).status_code
            == 409
        )
        write.assert_not_called()


def test_snapshot_server_computes_manifest_and_identity(api):
    client, _calls, state, headers = api
    state["role"] = "admin"
    with (
        patch("app.api.readiness.source_data", AsyncMock(return_value=source())),
        patch(
            "app.db.supabase.Supabase.worker_request",
            AsyncMock(return_value=httpx.Response(200, json={"id": USER_ID})),
        ) as write,
    ):
        r = client.get("/api/v1/admin/readiness/preview", headers=headers)
        assert (
            client.post(
                "/api/v1/admin/readiness/snapshots",
                headers=headers,
                json={"input_fingerprint": r.json()["input_fingerprint"]},
            ).status_code
            == 201
        )
        payload = write.call_args.kwargs["json"]
        assert payload["p_actor"] == USER_ID and payload["p_action"] == "snapshot"
        assert (
            '"deployment_allowed":false' in payload["p_payload"]["canonical_manifest"]
        )
        assert (
            client.post(
                "/api/v1/admin/readiness/snapshots",
                headers=headers,
                json={"input_fingerprint": "x", "status": "ready"},
            ).status_code
            == 422
        )


def test_acknowledgment_requires_confirmation_and_valid_reason(api):
    client, _calls, state, headers = api
    state["role"] = "admin"
    for body in (
        {"confirmed": False, "reason": "test"},
        {"confirmed": True, "reason": "   "},
    ):
        assert (
            client.post(
                f"/api/v1/admin/remediations/escalations/{USER_ID}/acknowledge",
                headers=headers,
                json=body,
            ).status_code
            == 422
        )
    assert (
        client.get(
            "/api/v1/admin/remediations/escalations?limit=51", headers=headers
        ).status_code
        == 422
    )
