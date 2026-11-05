import base64
import json
from time import time
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

PROJECT = "https://example.supabase.co"
USER_ID = "37cc9ee8-e7bb-4c71-aab6-d043d4e11140"
OTHER_ID = "37cc9ee8-e7bb-4c71-aab6-d043d4e11141"


def access_token(**changes):
    claims = {
        "iss": f"{PROJECT}/auth/v1",
        "aud": "authenticated",
        "exp": int(time()) + 300,
        "sub": USER_ID,
    } | changes
    payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    return f"header.{payload}.signature"


@pytest.fixture
def api():
    settings = Settings(
        _env_file=None,
        supabase_url=PROJECT,
        supabase_publishable_key="test-publishable-key",
        supabase_jwt_issuer="",
        supabase_jwt_audience="authenticated",
        api_docs_enabled=True,
        cors_allowed_origins="http://localhost:8082",
    )
    calls = []
    state = {"auth_status": 200, "role": "user", "profile_exists": True}
    expected = access_token()

    def upstream(request):
        calls.append(request)
        assert request.headers["apikey"] == "test-publishable-key"
        if request.url.path == "/auth/v1/user":
            return httpx.Response(
                state["auth_status"],
                json={"id": USER_ID, "email": "test@example.invalid"},
            )
        assert request.url.path == "/rest/v1/profiles"
        assert request.url.params["id"] == f"eq.{USER_ID}"
        assert request.headers["authorization"] == f"Bearer {expected}"
        profile = {"id": USER_ID, "full_name": "Test Member", "role": state["role"]}
        return httpx.Response(200, json=[profile] if state["profile_exists"] else [])

    transport = httpx.MockTransport(upstream)
    upstream_client = httpx.AsyncClient(transport=transport)
    with (
        patch("app.main.httpx.AsyncClient", return_value=upstream_client),
        TestClient(create_app(settings)) as client,
    ):
        yield client, calls, state, {"Authorization": f"Bearer {expected}"}


def test_public_health_and_docs(api):
    client, calls, _, _ = api
    assert client.get("/health").json() == {"status": "ok", "service": "accesslyn-api"}
    assert client.get("/api/v1/health").json()["version"] == "v1"
    assert client.get("/openapi.json").status_code == 200
    assert not calls


def test_openapi_disabled_by_default():
    with TestClient(
        create_app(Settings(_env_file=None, api_docs_enabled=False))
    ) as client:
        assert client.get("/openapi.json").status_code == 404
        assert client.get("/docs").status_code == 404


def test_cors_only_allows_configured_origins(api):
    client, _, _, _ = api
    headers = {
        "Origin": "http://localhost:8082",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization",
    }
    assert client.options("/api/v1/users/me", headers=headers).status_code == 200
    denied = client.options(
        "/api/v1/users/me", headers=headers | {"Origin": "https://untrusted.example"}
    )
    assert denied.status_code == 400
    assert "access-control-allow-origin" not in denied.headers


def test_missing_token_is_unauthorized(api):
    client, calls, _, _ = api
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert not calls


def test_auth_server_rejects_bad_signature(api):
    client, calls, state, headers = api
    state["auth_status"] = 403
    response = client.get("/api/v1/users/me", headers=headers)
    assert response.status_code == 401
    assert [req.url.path for req in calls] == ["/auth/v1/user"]


@pytest.mark.parametrize(
    "changes",
    [{"iss": "https://wrong.example"}, {"aud": "other"}, {"exp": 1}, {"sub": OTHER_ID}],
)
def test_bad_claims_are_rejected(api, changes):
    client, calls, _, _ = api
    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access_token(**changes)}"},
    )
    assert response.status_code == 401
    assert len(calls) == 1


def test_valid_identity_and_caller_scoped_profile(api):
    client, _, _, headers = api
    assert client.get("/api/v1/auth/me", headers=headers).json()["id"] == USER_ID
    response = client.get(f"/api/v1/users/me?user_id={OTHER_ID}", headers=headers)
    assert response.json() == {
        "id": USER_ID,
        "full_name": "Test Member",
        "role": "user",
    }


def test_only_database_admin_role_grants_access(api):
    client, _, state, headers = api
    assert client.get("/api/v1/admin/status", headers=headers).status_code == 403
    state["role"] = "admin"
    assert client.get("/api/v1/admin/status", headers=headers).json() == {
        "authorized": True,
        "role": "admin",
    }


def test_missing_profile_is_safe(api):
    client, _, state, headers = api
    state["profile_exists"] = False
    assert client.get("/api/v1/users/me", headers=headers).status_code == 404
    assert client.get("/api/v1/admin/status", headers=headers).status_code == 403


def test_upstream_failure_returns_safe_error(api):
    client, _, state, headers = api
    state["auth_status"] = 502
    response = client.get("/api/v1/users/me", headers=headers)
    assert response.status_code == 503
    assert response.json() == {"detail": "Account service temporarily unavailable."}


def test_map_markers_require_a_verified_caller(api):
    client, calls, state, headers = api
    assert client.get("/api/v1/map/markers").status_code == 401
    assert not calls
    state["auth_status"] = 403
    assert client.get("/api/v1/map/markers", headers=headers).status_code == 401


def test_map_returns_labeled_demo_markers_without_querying_the_database(api):
    client, calls, _, headers = api
    response = client.get("/api/v1/map/markers", headers=headers)
    assert response.status_code == 200
    payload = response.json()
    assert payload["source"] == "demo"
    assert payload["count"] == len(payload["data"]) == 3
    assert len({marker["id"] for marker in payload["data"]}) == 3
    for marker in payload["data"]:
        assert marker["status"] == "demo"
        assert marker["is_demo"] is True
        assert 40 < marker["latitude"] < 41
        assert 44 < marker["longitude"] < 45
    assert [request.url.path for request in calls] == ["/auth/v1/user"]
