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
    state = {
        "auth_status": 200,
        "role": "user",
        "profile_exists": True,
        "facility_status": 200,
        "facilities": [
            {
                "id": OTHER_ID,
                "name": "Test Clinic",
                "category": "clinic",
                "address": "Test street",
                "latitude": 40.17,
                "longitude": 44.5,
                "status": "verified",
                "distance_m": None,
            }
        ],
    }
    expected = access_token()

    def upstream(request):
        calls.append(request)
        assert request.headers["apikey"] == "test-publishable-key"
        if request.url.path == "/auth/v1/user":
            return httpx.Response(
                state["auth_status"],
                json={"id": USER_ID, "email": "test@example.invalid"},
            )
        if request.url.path == "/rest/v1/rpc/discover_facilities":
            assert request.headers["authorization"] == f"Bearer {expected}"
            return httpx.Response(state["facility_status"], json=state["facilities"])
        if request.url.path == "/rest/v1/facilities":
            assert request.url.params["status"] == "eq.verified"
            assert request.url.params["id"].startswith("eq.")
            return httpx.Response(
                state["facility_status"],
                json=[
                    row | {"description": "Public description", "created_by": USER_ID}
                    for row in state["facilities"]
                    if row["status"] == "verified"
                    and request.url.params["id"] == f"eq.{row['id']}"
                ],
            )
        if request.url.path == "/rest/v1/rpc/remediation_metrics":
            return httpx.Response(200, json=state.get("remediation_metrics", {}))
        if request.url.path.startswith("/rest/v1/remediation_"):
            table = request.url.path.rsplit("/", 1)[-1]
            data = state.get(table, [])
            if "id" in request.url.params:
                data = [
                    row for row in data if request.url.params["id"] == f"eq.{row['id']}"
                ]
            return httpx.Response(200, json=data)
        if request.url.path == "/rest/v1/rpc/scoring_review_candidates":
            return httpx.Response(200, json=state.get("review_candidates", []))
        if request.url.path == "/rest/v1/rpc/scoring_review_summary":
            return httpx.Response(200, json=state.get("review_summary", {}))
        if request.url.path.startswith("/rest/v1/scoring_review_"):
            table = request.url.path.rsplit("/", 1)[-1]
            data = state.get(table, [])
            if "id" in request.url.params:
                data = [
                    row for row in data if request.url.params["id"] == f"eq.{row['id']}"
                ]
            return httpx.Response(200, json=data)
        if request.url.path == "/rest/v1/rpc/scoring_evidence":
            assert request.method == "POST"
            return httpx.Response(
                state.get("scoring_status", 200),
                json={
                    "source_version": "source",
                    "evidence": {
                        "facility_id": OTHER_ID,
                        "features": state.get("scoring_features", []),
                    },
                },
            )
        if request.url.path == "/rest/v1/accessibility_score_snapshots":
            rows = state.get("score_rows", [])
            if "id" in request.url.params:
                rows = [r for r in rows if request.url.params["id"] == f"eq.{r['id']}"]
            else:
                assert request.url.params["order"] == "calculated_at.desc,id.desc"
                offset = int(request.url.params["offset"])
                rows = rows[offset : offset + int(request.url.params["limit"])]
            return httpx.Response(200, json=rows)
        if request.url.path == "/rest/v1/ai_analysis_jobs":
            assert request.headers["authorization"] == f"Bearer {expected}"
            return httpx.Response(200, json=state.get("analysis_jobs", []))
        if request.url.path == "/rest/v1/accessibility_features":
            assert request.url.params["facility_id"] == f"eq.{OTHER_ID}"
            assert request.url.params["facilities.status"] == "eq.verified"
            return httpx.Response(200, json=state.get("features", []))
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


def test_facility_routes_require_valid_credentials(api):
    client, calls, state, headers = api
    for endpoint in ("/api/v1/facilities", "/api/v1/facilities/geojson"):
        assert client.get(endpoint).status_code == 401
    assert not calls
    state["auth_status"] = 403
    assert client.get("/api/v1/facilities", headers=headers).status_code == 401


@pytest.mark.parametrize(
    "query",
    [
        "lat=91&lon=44&radius_m=10",
        "lat=40&lon=44&radius_m=-1",
        "lat=40&lon=44&radius_m=20001",
        "lat=40&radius_m=1000",
        "min_lat=40&max_lat=41&min_lon=45&max_lon=44",
        "min_lat=40&max_lat=41&min_lon=43&max_lon=46",
        "lat=40&lon=44&radius_m=10&min_lat=40&max_lat=41&min_lon=44&max_lon=45",
        "category=clinic%27%20OR%201%3D1",
        "limit=101",
    ],
)
def test_invalid_geographic_filters_are_rejected(api, query):
    client, calls, _, headers = api
    assert client.get(f"/api/v1/facilities?{query}", headers=headers).status_code == 422
    assert all(call.url.path == "/auth/v1/user" for call in calls)


@pytest.mark.parametrize(
    ("filters", "rpc"),
    [
        (
            "category=clinic&limit=2&offset=1",
            {"p_category": "clinic", "p_limit": "2", "p_offset": "1"},
        ),
        (
            "lat=40&lon=44&radius_m=2500",
            {"p_lat": "40.0", "p_lon": "44.0", "p_radius_m": "2500.0"},
        ),
        (
            "min_lat=40.1&max_lat=40.2&min_lon=44.4&max_lon=44.6",
            {
                "p_min_lat": "40.1",
                "p_max_lat": "40.2",
                "p_min_lon": "44.4",
                "p_max_lon": "44.6",
            },
        ),
    ],
)
def test_facility_queries_forward_bounded_params_and_caller_token(api, filters, rpc):
    client, calls, _, headers = api
    response = client.get(f"/api/v1/facilities?{filters}", headers=headers)
    assert response.status_code == 200
    assert response.json()["data"][0]["name"] == "Test Clinic"
    assert response.json()["count"] == 1
    assert response.json()["limit"] == int(rpc.get("p_limit", "50"))
    assert response.json()["offset"] == int(rpc.get("p_offset", "0"))
    assert dict(calls[-1].url.params).items() >= rpc.items()


def test_geojson_coordinates_are_longitude_first(api):
    client, _, _, headers = api
    response = client.get("/api/v1/facilities/geojson", headers=headers)
    assert response.headers["content-type"] == "application/geo+json"
    assert response.headers["x-result-count"] == "1"
    assert response.json()["type"] == "FeatureCollection"
    feature = response.json()["features"][0]
    assert feature["geometry"] == {"type": "Point", "coordinates": [44.5, 40.17]}
    assert feature["properties"]["status"] == "verified"


def test_empty_results_and_unpublished_records(api):
    client, _, state, headers = api
    state["facilities"][0]["status"] = "pending"
    assert client.get("/api/v1/facilities", headers=headers).status_code == 503
    state["facilities"] = []
    assert client.get("/api/v1/facilities", headers=headers).json()["data"] == []
    assert (
        client.get("/api/v1/facilities/geojson", headers=headers).json()["features"]
        == []
    )


def test_facility_upstream_failure_is_safe(api):
    client, _, state, headers = api
    state["facility_status"] = 500
    response = client.get("/api/v1/facilities", headers=headers)
    assert response.status_code == 503
    assert response.json() == {"detail": "Facility directory temporarily unavailable."}


def test_detail_exposes_only_public_fields(api):
    client, calls, _, headers = api
    response = client.get(f"/api/v1/facilities/{OTHER_ID}", headers=headers)
    assert response.status_code == 200
    assert response.json()["description"] == "Public description"
    assert response.json()["id"] == OTHER_ID
    assert "created_by" not in response.json()
    assert "distance_m" not in response.json()
    assert calls[-1].headers["authorization"] == headers["Authorization"]


def test_details_and_features_require_authentication_and_uuid(api):
    client, _, _, headers = api
    for suffix in ("", "/accessibility-features"):
        assert client.get(f"/api/v1/facilities/{OTHER_ID}{suffix}").status_code == 401
        assert (
            client.get(
                f"/api/v1/facilities/not-a-uuid{suffix}", headers=headers
            ).status_code
            == 422
        )


def test_hidden_and_nonexistent_facility_details_do_not_leak_features(api):
    client, calls, state, headers = api
    state["facilities"][0]["status"] = "pending"
    for facility_id in (OTHER_ID, USER_ID):
        for suffix in ("", "/accessibility-features"):
            result = client.get(
                f"/api/v1/facilities/{facility_id}{suffix}", headers=headers
            )
            assert result.status_code == 404
    assert not any(call.url.path == "/rest/v1/accessibility_features" for call in calls)


def test_empty_and_reported_accessibility_records(api):
    client, _, state, headers = api
    endpoint = f"/api/v1/facilities/{OTHER_ID}/accessibility-features"
    assert client.get(endpoint, headers=headers).json() == {
        "facility_id": OTHER_ID,
        "features": [],
        "count": 0,
    }
    state["features"] = [
        {
            "id": USER_ID,
            "feature_type": "wheelchair_ramp",
            "is_available": True,
            "condition": "good",
            "details": {
                "width_cm": 120,
                "slope_percent": 6.5,
                "door_width_cm": True,
                "private_notes": "Internal metadata",
                "height_cm": -1,
            },
        }
    ]
    result = client.get(endpoint, headers=headers).json()
    assert result["count"] == 1
    assert result["features"][0]["details"] == {"width_cm": 120, "slope_percent": 6.5}


def test_unavailable_facility_details_return_safe_error(api):
    client, _, state, headers = api
    state["facility_status"] = 502
    assert (
        client.get(f"/api/v1/facilities/{OTHER_ID}", headers=headers).status_code == 503
    )


def test_ontology_catalog_and_evaluation_authorization(api):
    client, calls, state, headers = api
    assert client.get("/api/v1/ontology").status_code == 401
    assert (
        "AccessibilityRule"
        in client.get("/api/v1/ontology", headers=headers).json()["classes"]
    )
    rules = client.get(
        "/api/v1/ontology/rules?feature_type=wheelchair_ramp", headers=headers
    ).json()
    assert len(rules["rules"]) == 2
    route = f"/api/v1/facilities/{OTHER_ID}/accessibility-evaluation"
    assert client.get(route, headers=headers).status_code == 403
    assert not any(call.url.path == "/rest/v1/accessibility_features" for call in calls)
    state["role"] = "admin"
    assert (
        client.get(
            "/api/v1/facilities/invalid/accessibility-evaluation", headers=headers
        ).status_code
        == 422
    )
    assert client.get(route, headers=headers).json()["results"] == []
    state["facilities"][0]["status"] = "pending"
    assert client.get(route, headers=headers).status_code == 404


def test_evaluation_uses_only_published_fields_and_does_not_write(api):
    client, calls, state, headers = api
    state["role"] = "admin"
    state["features"] = [
        {
            "id": OTHER_ID,
            "feature_type": "wheelchair_ramp",
            "is_available": False,
            "condition": None,
            "published_at": "2026-11-06T12:00:00Z",
            "published_fields": ["slope_percent"],
            "details": {"slope_percent": 11.5, "width_cm": 50},
        },
        {
            "id": USER_ID,
            "feature_type": "accessible_entrance",
            "is_available": True,
            "condition": None,
            "details": {"door_width_cm": 100},
        },
    ]
    response = client.get(
        f"/api/v1/facilities/{OTHER_ID}/accessibility-evaluation", headers=headers
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["facility_name"] == "Test Clinic"
    assert "overall_compliance" not in payload
    assert [result["outcome"] for result in payload["results"]] == ["fail", "unknown"]
    assert payload["results"][0]["input_value"] == 11.5
    assert all(call.method == "GET" for call in calls)
    assert not any("reports" in call.url.path for call in calls)


def test_invalid_ontology_catalog_is_a_controlled_failure(api, monkeypatch):
    client, _, _, headers = api

    def invalid():
        raise ValueError("private path")

    monkeypatch.setattr("app.api.ontology.load_assets", invalid)
    response = client.get("/api/v1/ontology", headers=headers)
    assert response.status_code == 503
    assert "private path" not in response.text


def test_evidence_analysis_admin_guard_and_disabled(api):
    client, _, state, headers = api
    path = f"/api/v1/admin/reports/{OTHER_ID}/ai-analysis"
    payload = {"image_ids": [USER_ID]}
    assert client.post(path, json=payload).status_code == 401
    assert client.post(path, headers=headers, json=payload).status_code == 403
    state["role"] = "admin"
    assert client.post(path, headers=headers, json={"image_ids": []}).status_code == 422
    assert client.post(path, headers=headers, json=payload).status_code == 503


def test_admin_queues_analysis_with_verified_identity(api):
    from unittest.mock import AsyncMock

    client, _, state, headers = api
    state["role"] = "admin"
    with patch(
        "app.api.ai_analysis.AnalysisStore.enqueue", new_callable=AsyncMock
    ) as enqueue:
        enqueue.return_value = OTHER_ID
        response = client.post(
            f"/api/v1/admin/reports/{OTHER_ID}/ai-analysis",
            headers=headers,
            json={"image_ids": [USER_ID]},
        )
    assert response.status_code == 202
    assert response.json() == {
        "job_id": OTHER_ID,
        "report_id": OTHER_ID,
        "status": "queued",
    }
    assert enqueue.await_args.args[0]["p_admin"] == USER_ID
    assert enqueue.await_args.args[0]["p_image"] == USER_ID


def test_analysis_results_are_admin_only(api):
    client, _, state, headers = api
    path = f"/api/v1/admin/ai-analysis/{OTHER_ID}"
    assert client.get(path).status_code == 401
    assert client.get(path, headers=headers).status_code == 403
    state["role"] = "admin"
    assert client.get(path, headers=headers).status_code == 404
    state["analysis_jobs"] = [
        {
            "id": OTHER_ID,
            "report_id": OTHER_ID,
            "image_id": USER_ID,
            "status": "completed",
            "model_id": "accesslyn-mock",
            "model_version": "1",
            "prompt_version": "evidence-v1",
            "created_at": "2026-11-06T00:00:00Z",
            "started_at": "2026-11-06T00:00:01Z",
            "completed_at": "2026-11-06T00:00:02Z",
            "attempt_count": 1,
            "error_code": None,
            "storage_path": "private",
            "findings": [
                {
                    "feature_type": "wheelchair_ramp",
                    "visual_presence": "uncertain",
                    "limitations": ["no_scale"],
                    "requires_human_review": True,
                }
            ],
        }
    ]
    response = client.get(path, headers=headers)
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json()["findings"][0]["requires_human_review"]
    assert "storage_path" not in response.json()


def test_verification_requires_admin_and_reuses_unchanged_snapshot(api):
    from unittest.mock import AsyncMock

    client, _, state, headers = api
    path = f"/api/v1/admin/reports/{OTHER_ID}/verification-assessments"
    assert client.post(path, json={}).status_code == 401
    assert client.post(path, headers=headers, json={}).status_code == 403
    state["role"] = "admin"
    evidence = {
        "report_id": OTHER_ID,
        "report_updated_at": "2026-11-06T12:00:00Z",
        "facility_id": USER_ID,
        "feature_type": "wheelchair_ramp",
        "status": "pending",
        "is_available": True,
        "measurements": {"width_cm": 100, "slope_percent": 7},
    }
    with (
        patch("app.db.supabase.Supabase.request", autospec=True) as request,
        patch(
            "app.db.supabase.Supabase.worker_request", new_callable=AsyncMock
        ) as save,
    ):
        token = access_token()

        async def upstream(_self, method, route, _token, **_options):
            if route == "/auth/v1/user":
                return httpx.Response(
                    200, json={"id": USER_ID, "email": "test@example.invalid"}
                )
            if route == "/rest/v1/profiles":
                return httpx.Response(
                    200, json=[{"id": USER_ID, "full_name": None, "role": "admin"}]
                )
            assert (method, route) == ("POST", "/rest/v1/rpc/verification_evidence")
            return httpx.Response(200, json=evidence)

        request.side_effect = upstream
        save.side_effect = [
            httpx.Response(200, json={"id": OTHER_ID, "reused": reused})
            for reused in (False, True)
        ]
        headers = {"Authorization": f"Bearer {token}"}
        first = client.post(path, headers=headers, json={})
        second = client.post(path, headers=headers, json={})
    assert (first.status_code, second.status_code) == (201, 200)
    assert second.json()["reused"]
    assert first.json()["assessment_id"] == second.json()["assessment_id"]
    assert save.await_args_list[0].kwargs == save.await_args_list[1].kwargs


def test_verification_automation_requires_admin_and_enforces_dry_run(api):
    client, _, state, headers = api
    jobs = "/api/v1/admin/verification-jobs"
    assert client.get(jobs).status_code == 401
    assert client.get(jobs, headers=headers).status_code == 403
    assert (
        client.post(f"{jobs}/enqueue-batch", headers=headers, json={}).status_code
        == 403
    )
    state["role"] = "admin"
    for payload in ({"dry_run": False}, {"limit": 26}, {"offset": -1}):
        assert (
            client.post(
                f"{jobs}/enqueue-batch", headers=headers, json=payload
            ).status_code
            == 422
        )


def test_worker_reliability_endpoints_require_admin(api):
    client, _, state, headers = api
    prefix = "/api/v1/admin"
    metrics = f"{prefix}/verification-worker/metrics"
    events = f"{prefix}/verification-jobs/{OTHER_ID}/events"
    retry = f"{prefix}/verification-jobs/{OTHER_ID}/retry"
    assert client.get(metrics).status_code == 401
    assert client.get(metrics, headers=headers).status_code == 403
    assert client.get(events, headers=headers).status_code == 403
    assert (
        client.post(retry, headers=headers, json={"reason": "test"}).status_code == 403
    )
    state["role"] = "admin"
    assert client.get(f"{metrics}?window_hours=169", headers=headers).status_code == 422
    assert client.post(retry, headers=headers, json={"reason": " "}).status_code == 422


def test_score_preview_requires_admin_and_does_not_write(api):
    client, calls, state, headers = api
    path = f"/api/v1/admin/facilities/{OTHER_ID}/accessibility-score/preview"
    assert client.get(path).status_code == 401
    assert client.get(path, headers=headers).status_code == 403
    state["role"] = "admin"
    response = client.get(path, headers=headers)
    assert response.status_code == 200
    assert response.json()["score"] is None
    assert response.json()["coverage"] == 0
    assert response.headers["Cache-Control"] == "no-store"
    assert not any("save_accessibility_score" in request.url.path for request in calls)
    state["scoring_status"] = 404
    assert client.get(path, headers=headers).status_code == 404


def test_score_save_rejects_stale_preview_and_reuses_identical_input(api):
    from unittest.mock import AsyncMock

    client, _, state, headers = api
    state["role"] = "admin"
    prefix = f"/api/v1/admin/facilities/{OTHER_ID}"
    preview = client.get(
        prefix + "/accessibility-score/preview", headers=headers
    ).json()
    payload = {
        "scoring_model_version": preview["scoring_model_version"],
        "expected_input_fingerprint": "0" * 64,
    }
    path = prefix + "/accessibility-scores"
    with patch(
        "app.db.supabase.Supabase.worker_request", new_callable=AsyncMock
    ) as write:
        assert client.post(path, headers=headers, json=payload).status_code == 409
        write.assert_not_awaited()
        payload["expected_input_fingerprint"] = preview["input_fingerprint"]
        write.side_effect = [
            httpx.Response(200, json={"score_id": OTHER_ID, "reused": value})
            for value in (False, True)
        ]
        assert client.post(path, headers=headers, json=payload).status_code == 201
        assert client.post(path, headers=headers, json=payload).status_code == 200
    payload["scoring_model_version"] = "unknown"
    assert client.post(path, headers=headers, json=payload).status_code == 422


def test_scoring_history_detail_explanations_are_read_only_and_private(api):
    from copy import deepcopy

    client, calls, state, headers = api
    prefix = f"/api/v1/admin/facilities/{OTHER_ID}"
    history_path = prefix + "/accessibility-scores"
    detail_path = f"/api/v1/admin/accessibility-scores/{OTHER_ID}"
    for path in [history_path, detail_path]:
        assert client.get(path).status_code == 401
        assert client.get(path, headers=headers).status_code == 403
    assert client.post(history_path, headers=headers, json={}).status_code == 403
    state["role"] = "admin"
    preview = client.get(
        prefix + "/accessibility-score/preview", headers=headers
    ).json()
    assert preview["explanation"]["coverage_threshold"] == 80
    original = {
        key: value
        for key, value in preview.items()
        if key not in ("can_save", "explanation")
    }
    state["score_rows"] = [
        {
            "id": OTHER_ID,
            "facility_id": OTHER_ID,
            "calculated_at": "2026-11-08T00:00:00Z",
            "result": original,
            "input_snapshot": {"facility_id": OTHER_ID, "features": []},
        }
    ]
    frozen = deepcopy(state["score_rows"])
    response = client.get(history_path, headers=headers)
    assert response.status_code == 200 and not response.json()["data"][0]["stale"]
    assert (
        client.get(history_path + "?offset=1&limit=1", headers=headers).json()["data"]
        == []
    )
    assert client.get(history_path + "?offset=-1", headers=headers).status_code == 422
    detail = client.get(detail_path, headers=headers).json()
    assert detail["result"] == original
    assert detail["explanation"] == preview["explanation"]
    state["scoring_features"] = [
        {
            "id": OTHER_ID,
            "feature_type": "wheelchair_ramp",
            "is_available": True,
            "measurements": {"width_cm": 100, "slope_percent": 5},
            "published_at": "2026-11-08T00:00:00Z",
            "publications": [],
        }
    ]
    changed = client.get(detail_path, headers=headers).json()
    assert changed["stale"] and changed["result"] == original
    assert changed["explanation"] == detail["explanation"]
    assert state["score_rows"] == frozen
    assert (
        client.get(
            f"/api/v1/admin/accessibility-scores/{USER_ID}", headers=headers
        ).status_code
        == 404
    )
    assert not any("save_accessibility_score" in r.url.path for r in calls)
    forbidden = (
        "signed_url",
        "report_images",
        "confidence",
        "service_role",
        "test-publishable-key",
    )
    assert all(word not in json.dumps(changed) for word in forbidden)


def test_preview_persist_history_detail_round_trip(api):
    from unittest.mock import AsyncMock

    client, _, state, headers = api
    state["role"] = "admin"
    prefix = f"/api/v1/admin/facilities/{OTHER_ID}"
    preview = client.get(
        prefix + "/accessibility-score/preview", headers=headers
    ).json()
    writes = []

    async def save(_method, path, **options):
        assert path == "/rest/v1/rpc/save_accessibility_score"
        payload = options["json"]
        assert "explanation" not in payload["p_result"]
        reused = bool(writes)
        if not reused:
            writes.append(payload)
            state["score_rows"] = [
                {
                    "id": OTHER_ID,
                    "facility_id": OTHER_ID,
                    "calculated_at": "2026-11-08T00:00:00Z",
                    "result": payload["p_result"],
                    "input_snapshot": {"facility_id": OTHER_ID, "features": []},
                }
            ]
        return httpx.Response(200, json={"score_id": OTHER_ID, "reused": reused})

    with patch(
        "app.db.supabase.Supabase.worker_request",
        new_callable=AsyncMock,
        side_effect=save,
    ):
        body = {
            "scoring_model_version": preview["scoring_model_version"],
            "expected_input_fingerprint": preview["input_fingerprint"],
        }
        assert (
            client.post(
                prefix + "/accessibility-scores", headers=headers, json=body
            ).status_code
            == 201
        )
        assert (
            client.post(
                prefix + "/accessibility-scores", headers=headers, json=body
            ).status_code
            == 200
        )
    assert len(writes) == 1
    history = client.get(prefix + "/accessibility-scores", headers=headers).json()[
        "data"
    ]
    detail = client.get(
        f"/api/v1/admin/accessibility-scores/{history[0]['id']}", headers=headers
    ).json()
    assert detail["result"]["input_fingerprint"] == preview["input_fingerprint"]
    assert detail["explanation"] == preview["explanation"]


def test_concurrent_identical_score_requests_reuse_one_upstream_snapshot(api):
    """API concurrency contract with a serialized test upstream, not a DB load test."""
    from concurrent.futures import ThreadPoolExecutor
    from threading import Lock
    from unittest.mock import AsyncMock

    client, _, state, headers = api
    state["role"] = "admin"
    prefix = f"/api/v1/admin/facilities/{OTHER_ID}"
    preview = client.get(
        prefix + "/accessibility-score/preview", headers=headers
    ).json()
    body = {
        "scoring_model_version": preview["scoring_model_version"],
        "expected_input_fingerprint": preview["input_fingerprint"],
    }
    lock = Lock()
    saved = {}

    async def upstream(_method, _path, **options):
        payload = options["json"]
        key = (payload["p_facility"], payload["p_result"]["input_fingerprint"])
        with lock:
            reused = key in saved
            saved.setdefault(key, OTHER_ID)
        return httpx.Response(200, json={"score_id": saved[key], "reused": reused})

    def persist(_):
        return client.post(prefix + "/accessibility-scores", headers=headers, json=body)

    with (
        patch(
            "app.db.supabase.Supabase.worker_request",
            new_callable=AsyncMock,
            side_effect=upstream,
        ),
        ThreadPoolExecutor(max_workers=2) as pool,
    ):
        responses = list(pool.map(persist, range(2)))
    assert sorted(r.status_code for r in responses) == [200, 201]
    assert len(saved) == 1
    assert len({r.json()["score_id"] for r in responses}) == 1
    assert client.post(prefix + "/accessibility-scores", json=body).status_code == 401
    assert (
        client.post(
            prefix + "/accessibility-scores",
            headers=headers,
            json=body | {"score": 100},
        ).status_code
        == 422
    )


def test_on_demand_worker_cannot_be_run_by_public_or_community_callers(api):
    client, _, state, headers = api
    path = "/api/v1/admin/verification-worker/run"
    assert client.post(path).status_code == 401
    assert client.post(path, headers=headers).status_code == 403
    state["role"] = "admin"
    # Continuous-worker deployments reject this operation without touching the DB.
    assert client.post(path, headers=headers).status_code == 409


def test_on_demand_worker_uses_private_configuration_and_sanitizes_errors(api):
    from unittest.mock import AsyncMock

    import psycopg
    from pydantic import SecretStr

    client, _, state, headers = api
    state["role"] = "admin"
    settings = client.app.state.supabase.settings
    settings.verification_execution_mode = "on_demand"
    path = "/api/v1/admin/verification-worker/run"
    assert client.post(path, headers=headers).status_code == 503
    settings.verification_worker_dsn = SecretStr("private-scoped-dsn")
    with patch("app.workers.verification_worker.run_once", AsyncMock()) as run:
        run.return_value = {"processed": False, "job_id": None}
        response = client.post(path, headers=headers)
        assert response.status_code == 200
        assert response.json() == {"processed": False, "job_id": None}
        run.assert_awaited_once_with("private-scoped-dsn", settings)
        run.side_effect = psycopg.OperationalError("private-scoped-dsn")
        failed = client.post(path, headers=headers)
        assert failed.status_code == 503
        assert "private-scoped-dsn" not in failed.text


def test_profile_editor_requires_authentication(api):
    client, _, _, _ = api
    assert client.get('/api/v1/users/me/account').status_code == 401
    assert client.put('/api/v1/users/me/avatar', content=b'not-a-photo').status_code == 401
    assert client.post('/api/v1/users/me/avatar/remove').status_code == 401
