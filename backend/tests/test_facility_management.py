from unittest.mock import AsyncMock, patch

import httpx
import pytest
from test_api import OTHER_ID, USER_ID
from test_api import api as api  # noqa: PLC0414

BASE = {
    "name": "New clinic",
    "category": "clinic",
    "address": "Yerevan test",
    "latitude": 40.18,
    "longitude": 44.51,
    "reason": "Synthetic sourced location",
    "request_id": OTHER_ID,
}


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("get", "", None),
        ("get", f"/{OTHER_ID}", None),
        ("post", "", BASE),
        ("put", f"/{OTHER_ID}", {**BASE, "expected_version": 1}),
    ],
)
def test_management_admin_only(api, method, path, body):
    client, _calls, _state, headers = api
    kwargs = {"json": body} if body else {}
    assert (
        client.request(method, "/api/v1/admin/facilities" + path, **kwargs).status_code
        == 401
    )
    assert (
        client.request(
            method, "/api/v1/admin/facilities" + path, headers=headers, **kwargs
        ).status_code
        == 403
    )


@pytest.mark.parametrize(
    "change",
    [
        {"latitude": 91},
        {"longitude": 181},
        {"latitude": None},
        {"name": " "},
        {"address": ""},
        {"reason": " "},
        {"status": "public"},
        {"created_by": USER_ID},
        {"confirmed_public_change": "true"},
    ],
)
def test_invalid_directory_payload(api, change):
    client, _calls, state, headers = api
    state["role"] = "admin"
    assert (
        client.post(
            "/api/v1/admin/facilities", headers=headers, json=BASE | change
        ).status_code
        == 422
    )


def test_write_derives_actor_and_default_hidden(api):
    client, _calls, state, headers = api
    state["role"] = "admin"
    with patch(
        "app.db.supabase.Supabase.worker_request",
        AsyncMock(
            return_value=httpx.Response(
                200, json={"id": OTHER_ID, "management_version": 1, "status": "pending"}
            )
        ),
    ) as write:
        assert (
            client.post(
                "/api/v1/admin/facilities", headers=headers, json=BASE
            ).status_code
            == 201
        )
        params = write.call_args.kwargs["json"]
        assert params["p_actor"] == USER_ID and params["p_id"] is None
        assert params["p_payload"]["status"] == "pending"


@pytest.mark.parametrize("code", [400, 403, 404, 409, 500])
def test_controlled_write_errors(api, code):
    client, _calls, state, headers = api
    state["role"] = "admin"
    with patch(
        "app.db.supabase.Supabase.worker_request",
        AsyncMock(return_value=httpx.Response(code, json={"message": "private SQL"})),
    ):
        r = client.post("/api/v1/admin/facilities", headers=headers, json=BASE)
        assert (
            r.status_code == ({400: 422, 500: 503}.get(code, code))
            and "private SQL" not in r.text
        )


def test_versioned_edit_exact_identity_and_input(api):
    client, _calls, state, headers = api
    state["role"] = "admin"
    data = {k: v for k, v in BASE.items() if k != "request_id"} | {
        "expected_version": 2,
        "status": "verified",
        "confirmed_public_change": True,
    }
    with patch(
        "app.db.supabase.Supabase.worker_request",
        AsyncMock(return_value=httpx.Response(200, json={"id": OTHER_ID})),
    ) as write:
        assert (
            client.put(
                f"/api/v1/admin/facilities/{OTHER_ID}", headers=headers, json=data
            ).status_code
            == 200
        )
        assert write.call_args.kwargs["json"]["p_payload"]["expected_version"] == 2
        assert write.call_args.kwargs["json"]["p_id"] == OTHER_ID
        assert (
            client.put(
                f"/api/v1/admin/facilities/{OTHER_ID}",
                headers=headers,
                json=data | {"expected_version": True},
            ).status_code
            == 422
        )


def test_filtered_directory_is_bounded(api):
    client, _calls, state, headers = api
    state["role"] = "admin"
    with patch("app.api.facility_management.rows", AsyncMock(return_value=[])) as read:
        assert client.get(
            "/api/v1/admin/facilities?status=pending&category=clinic&offset=20",
            headers=headers,
        ).json() == {"data": []}
        assert (
            read.call_args.kwargs["status"] == "eq.pending"
            and read.call_args.kwargs["offset"] == 20
        )
    assert (
        client.get("/api/v1/admin/facilities?limit=51", headers=headers).status_code
        == 422
    )
