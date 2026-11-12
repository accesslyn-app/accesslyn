from copy import deepcopy
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, patch

import pytest
from test_api import OTHER_ID
from test_api import api as api  # noqa: PLC0414

from app.api.reconciliation_readiness import readiness_value
from app.facilities.reconciliation_analytics import (
    aging,
    case_filter,
    consistency,
    summarize,
)
from app.integration.isolated_api import empty_source
from app.scoring.readiness import canonical

NOW = datetime(2026, 11, 12, tzinfo=UTC)
ROOT = "/api/v1/admin"


def fixture():
    before = {
        "id": "facility",
        "name": "Original",
        "management_version": 1,
        "status": "verified",
    }
    after = before | {"name": "Corrected", "management_version": 2}
    case = {
        "id": "case",
        "facility_id": "facility",
        "status": "applied",
        "priority": "P0",
        "created_at": (NOW - timedelta(hours=12)).isoformat(),
        "current_version": 2,
        "warning_hours": 4,
        "critical_hours": 12,
        "assigned_to": None,
        "rule_code": "INCOMPLETE_METADATA",
    }
    return {
        "cases": [case],
        "proposals": [
            {
                "id": "proposal",
                "case_id": "case",
                "proposed_by": "author",
                "before_snapshot": before,
                "proposed_changes": {"name": "Corrected"},
                "expected_facility_version": 1,
                "revision": 1,
            }
        ],
        "decisions": [
            {
                "proposal_id": "proposal",
                "reviewer_id": "reviewer",
                "decision": "approved",
            }
        ],
        "events": [
            {
                "case_id": "case",
                "event_type": name,
                "created_at": NOW.isoformat(),
                "details": details,
            }
            for name, details in (
                ("apply_attempt", {}),
                ("apply_failed", {}),
                ("apply_attempt", {}),
                (
                    "apply",
                    {"proposal_id": "proposal", "before": before, "after": after},
                ),
            )
        ],
        "directory_audits": [
            {"facility_id": "facility", "before": before, "after": after}
        ],
        "quality_runs": [],
        "escalations": [],
    }


@pytest.mark.parametrize(
    ("priority", "warning", "critical"),
    [
        ("P0", 4, 12),
        ("P1", 24, 72),
        ("P2", 72, 168),
        ("P3", 168, 336),
    ],
)
def test_age_boundaries(priority, warning, critical):
    case = fixture()["cases"][0] | {
        "priority": priority,
        "created_at": NOW.isoformat(),
        "warning_hours": warning,
        "critical_hours": critical,
    }
    assert (
        aging(case, NOW + timedelta(hours=warning, microseconds=-1))["level"] == "none"
    )
    assert aging(case, NOW + timedelta(hours=warning))["level"] == "warning"
    assert aging(case, NOW + timedelta(hours=critical))["level"] == "critical"
    assert (
        aging(case | {"status": "verified"}, NOW + timedelta(days=60))["level"]
        == "not_applicable"
    )


def test_analytics_has_distinct_denominators_and_window():
    source = fixture()
    cases = case_filter(source, {"outcome": "approved", "created_before": NOW})
    metrics = summarize(source, cases, NOW)
    assert (
        metrics["open_cases"]
        == metrics["awaiting_verification"]
        == metrics["proposal_count"]
        == 1
    )
    assert metrics["application_failure_rate"] == {
        "numerator": 1,
        "denominator": 2,
        "value": 0.5,
    }
    assert metrics["overdue_rate"]["value"] == 1
    assert metrics["completion_rate"]["value"] == 0
    assert metrics["median_resolution_hours"] is None
    assert summarize(source, [], NOW)["application_failure_rate"]["value"] is None
    assert summarize(source, [], NOW)["overdue_rate"]["value"] is None
    assert (
        case_filter(
            source, {"created_before": datetime.fromisoformat(cases[0]["created_at"])}
        )
        == []
    )


@pytest.mark.parametrize(
    "status",
    [
        "open",
        "investigating",
        "proposed",
        "needs_revision",
        "approved",
        "applied",
        "verified",
        "closed_distinct",
        "rejected",
    ],
)
def test_each_state_has_case_count(status):
    source = fixture()
    source["cases"][0]["status"] = status
    metrics = summarize(source, source["cases"], NOW)
    assert metrics["by_status"] == {status: 1}
    assert metrics["completion_rate"]["value"] == (
        status in {"verified", "closed_distinct", "rejected"}
    )


def integration_fixture():
    return empty_source() | {
        "facilities": [
            {"id": "facility", "status": "verified", "management_version": 2}
        ],
        "public_map": [{"id": "facility"}],
    }


def test_d26_07_unverified_critical_correction_is_a_blocker():
    results = consistency(fixture(), integration_fixture(), NOW)
    assert {row["code"] for row in results} == {
        "UNVERIFIED_CORRECTION",
        "QUALITY_REEVALUATION_PENDING",
        "RECONCILIATION_ESCALATION_CRITICAL",
        "UNRESOLVED_P0",
    }
    assert (
        next(row for row in results if row["code"] == "UNVERIFIED_CORRECTION")[
            "severity"
        ]
        == "blocking"
    )


def test_verified_correction_and_tampered_audit():
    source = fixture()
    source["cases"][0]["status"] = "verified"
    source["events"].append(
        {
            "case_id": "case",
            "event_type": "verify",
            "created_at": NOW.isoformat(),
            "details": {
                "run_id": "run",
                "after": source["directory_audits"][0]["after"],
            },
        }
    )
    source["quality_runs"] = ["run"]
    assert consistency(source, integration_fixture(), NOW) == []
    source["directory_audits"].clear()
    source["proposals"][0]["expected_facility_version"] = 9
    altered = integration_fixture() | {"public_map": []}
    assert {row["code"] for row in consistency(source, altered, NOW)} == {
        "APPLICATION_AUDIT_MISSING",
        "CORRECTION_VERSION_MISMATCH",
        "PUBLIC_VISIBILITY_MISMATCH",
    }


def test_d26_12_and_16_pending_acceptance_and_equivalent_results():
    payload = {
        "integration": integration_fixture(),
        "reconciliation": fixture(),
        "fingerprint": "a" * 64,
    }
    before = deepcopy(payload)
    first = readiness_value(payload, None, NOW)
    second = readiness_value(payload, None, NOW)
    assert canonical(first) == canonical(second) and payload == before
    assert first["status"] == "blocked"
    assert {"day20", "day22", "day25"} <= {row["source"] for row in first["blockers"]}
    assert not first["deployment_allowed"] and not first["public_scoring_allowed"]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/facility-reconciliation/analytics"),
        ("GET", "/facility-reconciliation/aging"),
        ("GET", "/facility-reconciliation/escalations"),
        ("POST", "/facility-reconciliation/escalations/evaluate"),
        ("POST", f"/facility-reconciliation/escalations/{OTHER_ID}/acknowledge"),
        ("GET", "/facility-reconciliation/consistency"),
        ("GET", "/demonstration-readiness/preview"),
        ("POST", "/demonstration-readiness/reports"),
        ("GET", "/demonstration-readiness/reports"),
        ("GET", f"/demonstration-readiness/reports/{OTHER_ID}"),
    ],
)
def test_d26_14_admin_only(api, method, path):
    client, _, _, headers = api
    assert client.request(method, ROOT + path).status_code == 401
    assert client.request(method, ROOT + path, headers=headers).status_code == 403


def test_d26_15_preview_does_not_write_and_stale_save_conflicts(api):
    client, _, state, headers = api
    state["role"] = "admin"
    payload = {
        "integration": integration_fixture(),
        "reconciliation": fixture(),
        "fingerprint": "a" * 64,
    }
    with (
        patch(
            "app.api.reconciliation_readiness.source", AsyncMock(return_value=payload)
        ),
        patch("app.api.reconciliation_readiness.rows", AsyncMock(return_value=[])),
        patch("app.db.supabase.Supabase.worker_request", AsyncMock()) as write,
    ):
        response = client.get(
            ROOT + "/demonstration-readiness/preview", headers=headers
        )
        assert response.status_code == 200 and response.json()["status"] == "blocked"
        stale = client.post(
            ROOT + "/demonstration-readiness/reports",
            headers=headers,
            json={"input_fingerprint": "0" * 64},
        )
        assert stale.status_code == 409
        write.assert_not_awaited()
