from unittest.mock import AsyncMock, patch

import httpx
import pytest
from test_api import OTHER_ID, USER_ID
from test_api import api as api  # noqa: PLC0414

ROOT = "/api/v1/admin/facility-reconciliation"
CASE = f"/cases/{OTHER_ID}"
PROPOSAL = f"/proposals/{OTHER_ID}"
VERSION = {"expected_version": 2}
REASON = VERSION | {"reason": "Reviewed directory evidence"}


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/cases"),
        ("POST", "/cases"),
        ("GET", CASE),
        ("PATCH", f"{CASE}/assignment"),
        ("POST", f"{CASE}/evidence"),
        ("POST", f"{CASE}/proposals"),
        ("GET", PROPOSAL),
        ("POST", f"{PROPOSAL}/decision"),
        ("POST", f"{PROPOSAL}/apply"),
        ("POST", f"{CASE}/verify"),
        ("POST", f"{CASE}/close-distinct"),
        ("GET", f"{CASE}/events"),
        ("GET", "/metrics"),
    ],
)
def test_reconciliation_requires_admin(api, method, path):
    client, _, _, headers = api
    assert client.request(method, ROOT + path).status_code == 401
    assert client.request(method, ROOT + path, headers=headers).status_code == 403


@pytest.mark.parametrize(
    ("path", "body"),
    [
        (f"{CASE}/proposals", REASON | {"changes": {"status": "verified"}}),
        (f"{CASE}/proposals", REASON | {"changes": {}}),
        (f"{CASE}/proposals", REASON | {"changes": {"latitude": 91}}),
        (f"{CASE}/proposals", REASON | {"changes": {"name": None}}),
        (
            f"{CASE}/evidence",
            VERSION
            | {
                "evidence_type": "documentation",
                "reference": "https://example.invalid/private?token=secret",
                "description": "Invalid reference",
            },
        ),
        (f"{PROPOSAL}/apply", VERSION | {"confirmed": False}),
        (f"{PROPOSAL}/decision", VERSION | {"decision": "approved", "reason": " "}),
    ],
)
def test_reconciliation_rejects_invalid_body_before_rpc(api, path, body):
    client, _, state, headers = api
    state["role"] = "admin"
    with patch("app.db.supabase.Supabase.worker_request", AsyncMock()) as write:
        assert client.post(ROOT + path, headers=headers, json=body).status_code == 422
        write.assert_not_awaited()


@pytest.mark.parametrize(
    ("upstream", "expected"), [(200, 200), (403, 403), (404, 404), (409, 409)]
)
def test_apply_uses_jwt_actor_and_exact_proposal(api, upstream, expected):
    client, _, state, headers = api
    state["role"] = "admin"
    body = VERSION | {"confirmed": True, "confirmed_public_change": True}
    with patch(
        "app.db.supabase.Supabase.worker_request",
        AsyncMock(
            return_value=httpx.Response(upstream, json={"operation_id": OTHER_ID})
        ),
    ) as write:
        result = client.post(ROOT + f"{PROPOSAL}/apply", headers=headers, json=body)
        assert result.status_code == expected
        write.assert_awaited_once_with(
            "POST",
            "/rest/v1/rpc/facility_reconciliation_action",
            json={
                "p_actor": USER_ID,
                "p_action": "apply",
                "p_id": OTHER_ID,
                "p_payload": body,
            },
        )


def test_proposal_sends_only_changed_fields(api):
    client, _, state, headers = api
    state["role"] = "admin"
    with patch(
        "app.db.supabase.Supabase.worker_request",
        AsyncMock(return_value=httpx.Response(200, json={"status": "proposed"})),
    ) as write:
        result = client.post(
            ROOT + f"{CASE}/proposals",
            headers=headers,
            json=REASON | {"changes": {"name": " Updated Clinic ", "description": ""}},
        )
        assert result.status_code == 200
        assert write.call_args.kwargs["json"]["p_payload"]["changes"] == {
            "name": "Updated Clinic",
            "description": None,
        }


def test_case_filters_and_bounded_pagination(api):
    client, _, state, headers = api
    state["role"] = "admin"
    with patch(
        "app.api.facility_reconciliation.rows", AsyncMock(return_value=[])
    ) as read:
        result = client.get(
            ROOT + "/cases",
            headers=headers,
            params={
                "status": "approved",
                "priority": "P1",
                "assigned_to": USER_ID,
                "facility_id": OTHER_ID,
                "source_finding_id": OTHER_ID,
                "offset": 20,
            },
        )
        assert result.json() == {"data": []}
        assert read.call_args.kwargs == {
            "select": "*",
            "order": "updated_at.desc,id.desc",
            "limit": 20,
            "offset": 20,
            "status": "eq.approved",
            "priority": "eq.P1",
            "assigned_to": f"eq.{USER_ID}",
            "facility_id": f"eq.{OTHER_ID}",
            "source_finding_id": f"eq.{OTHER_ID}",
        }
