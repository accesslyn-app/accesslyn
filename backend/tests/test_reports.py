import json
from io import BytesIO
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from test_api import OTHER_ID, PROJECT, USER_ID, access_token

from app.core.config import Settings
from app.main import create_app

ID = "aa000000-0000-4000-8000-000000000001"
FORM = {
    "request_id": ID,
    "feature_type": "wheelchair_ramp",
    "observation": "Ramp at the entrance.",
    "is_available": True,
    "measurements": {"width_cm": 120},
}


@pytest.fixture
def report_api():
    settings = Settings(
        _env_file=None, supabase_url=PROJECT, supabase_publishable_key="test-key"
    )
    state = {
        "row": None,
        "foreign": False,
        "object": None,
        "metadata": None,
        "metadata_failure": False,
    }
    calls = []
    token = access_token()

    def upstream(request):
        path = request.url.path
        calls.append(request)
        assert request.headers["authorization"] == f"Bearer {token}"
        if path == "/auth/v1/user":
            return httpx.Response(200, json={"id": USER_ID})
        if path == "/rest/v1/profiles":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": USER_ID,
                        "full_name": "Test reviewer",
                        "role": state.get("role", "user"),
                    }
                ],
            )
        if path == "/rest/v1/rpc/publication_candidates":
            return httpx.Response(
                200, json={"data": [], "count": 0, "total": 0, "limit": 20, "offset": 0}
            )
        if path == "/rest/v1/rpc/accessibility_publication":
            body = json.loads(request.content)
            if body.get("p_action") is None:
                return httpx.Response(
                    200,
                    json={
                        "report_id": ID,
                        "facility_id": OTHER_ID,
                        "facility_name": "Test Clinic",
                        "feature_type": "wheelchair_ramp",
                        "current": {"is_available": None, "measurements": {}},
                        "proposed": {
                            "is_available": True,
                            "measurements": {"width_cm": 120},
                        },
                        "has_feature": False,
                        "version": "a" * 32,
                        "publication_status": "unpublished",
                    },
                )
            if state.get("publication"):
                return httpx.Response(409)
            if body["p_action"] == "publish":
                assert body["p_version"] == "a" * 32 and body["p_measurements"] == [
                    "width_cm"
                ]
                assert "facility_id" not in body
            state["publication"] = (
                "published" if body["p_action"] == "publish" else "dismissed"
            )
            return httpx.Response(
                200,
                json={
                    "report_id": ID,
                    "publication_status": state["publication"],
                    "performed_at": "2026-11-06T12:30:00Z",
                },
            )
        if path == "/rest/v1/rpc/moderation_summary":
            return httpx.Response(
                200,
                json=[
                    {
                        "total_reports": 1,
                        "pending_reports": 1,
                        "verified_reports": 0,
                        "rejected_reports": 0,
                        "total_facilities": 5,
                    }
                ],
            )
        if path == "/rest/v1/rpc/decide_accessibility_report":
            body = json.loads(request.content)
            if state["row"] is None or state["row"]["id"] != body["p_report_id"]:
                return httpx.Response(404)
            if state["row"]["status"] != "pending":
                return httpx.Response(409)
            status = "verified" if body["p_decision"] == "approve" else "rejected"
            state["row"]["status"] = status
            state["audit"] = {
                "actor_id": USER_ID,
                "created_at": "2026-11-05T12:30:00Z",
                "details": {"review_note": body["p_review_note"]},
            }
            return httpx.Response(
                200,
                json=[
                    {
                        "report_id": ID,
                        "status": status,
                        "reviewed_at": "2026-11-05T12:30:00Z",
                    }
                ],
            )
        if path == "/rest/v1/audit_logs":
            return httpx.Response(
                200, json=[state["audit"]] if state.get("audit") else []
            )
        if path == "/rest/v1/facilities":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": OTHER_ID,
                        "name": "Test Clinic",
                        "category": "clinic",
                        "address": None,
                        "latitude": 40.17,
                        "longitude": 44.5,
                        "status": "verified",
                    }
                ]
                if request.url.params["id"] == f"eq.{OTHER_ID}"
                else [],
            )
        if path == "/rest/v1/accessibility_reports":
            if request.method == "POST":
                if state["row"]:
                    return httpx.Response(409)
                body = json.loads(request.content)
                assert body["user_id"] == USER_ID and body["status"] == "pending"
                state["row"] = body | {
                    "created_at": "2026-11-05T12:00:00Z",
                    "facilities": {"name": "Test Clinic"},
                }
                return httpx.Response(201, json=[state["row"]])
            if request.url.params.get("status"):
                assert request.url.params["order"] == "created_at.desc,id.desc"
                if (
                    not state["row"]
                    or request.url.params["status"] != f"eq.{state['row']['status']}"
                ):
                    return httpx.Response(200, json=[])
                return httpx.Response(
                    200, json=[state["row"] | {"report_images": [{"count": 1}]}]
                )
            if request.url.params.get("id") is None:
                assert request.url.params["user_id"] == f"eq.{USER_ID}"
                assert request.url.params["order"] == "created_at.desc,id.desc"
            if state["foreign"] or not state["row"]:
                return httpx.Response(200, json=[])
            return httpx.Response(200, json=[state["row"]])
        if path == "/rest/v1/report_images":
            if request.method == "POST":
                if state["metadata_failure"]:
                    return httpx.Response(500)
                state["metadata"] = json.loads(request.content)
                return httpx.Response(201)
            return httpx.Response(
                200, json=[state["metadata"]] if state["metadata"] else []
            )
        if path.startswith("/storage/v1/object/sign/report-images/"):
            assert json.loads(request.content)["expiresIn"] == 120
            return httpx.Response(
                200,
                json={"signedURL": path.removeprefix("/storage/v1") + "?token=test"},
            )
        if path.startswith("/storage/v1/object/report-images/"):
            assert f"/{USER_ID}/{ID}/" in path
            if request.method == "GET":
                return httpx.Response(200, content=state["object"])
            assert request.headers["content-type"] == "image/png"
            assert request.headers["x-upsert"] == "false"
            if state["object"]:
                return httpx.Response(409)
            state["object"] = request.content
            return httpx.Response(200)
        raise AssertionError(path)

    upstream_client = httpx.AsyncClient(transport=httpx.MockTransport(upstream))
    with (
        patch("app.main.httpx.AsyncClient", return_value=upstream_client),
        TestClient(create_app(settings)) as client,
    ):
        yield client, calls, state, {"Authorization": f"Bearer {token}"}


def png_bytes():
    buffer = BytesIO()
    Image.new("RGB", (2, 2)).save(buffer, format="PNG")
    return buffer.getvalue()


def create(client, headers, form=FORM, facility=OTHER_ID):
    return client.post(
        f"/api/v1/facilities/{facility}/reports", json=form, headers=headers
    )


def test_pending_report_idempotent_and_listed_under_caller(report_api):
    client, _, _, headers = report_api
    first = create(client, headers)
    assert first.status_code == 201
    assert first.json()["status"] == "pending"
    assert "user_id" not in first.json()
    assert create(client, headers).json() == first.json()
    assert (
        create(client, headers, FORM | {"observation": "Different"}).status_code == 409
    )
    history = client.get("/api/v1/reports/me?limit=2&offset=0", headers=headers).json()
    assert history["limit"] == 2 and history["count"] == 1
    assert history["data"][0]["facility_name"] == "Test Clinic"
    assert "observation" not in history["data"][0]
    assert (
        client.get(f"/api/v1/reports/{ID}", headers=headers).json()["observation"]
        == FORM["observation"]
    )


@pytest.mark.parametrize(
    "invalid",
    [
        {"status": "verified"},
        {"user_id": OTHER_ID},
        {"feature_type": "unknown"},
        {"observation": " "},
        {"measurements": {"height_cm": 5}},
        {"measurements": {"width_cm": "120"}},
        {"measurements": {"slope_percent": 101}},
    ],
)
def test_report_rejects_invalid_input(report_api, invalid):
    client, calls, _, headers = report_api
    assert create(client, headers, FORM | invalid).status_code == 422
    assert not any(call.method == "POST" for call in calls)


def test_report_auth_and_private_ownership(report_api):
    client, calls, state, headers = report_api
    assert create(client, {}).status_code == 401
    assert create(client, {"Authorization": "Bearer fake"}).status_code == 401
    assert create(client, headers, facility=USER_ID).status_code == 404
    assert create(client, headers).status_code == 201
    state["foreign"] = True
    assert client.get(f"/api/v1/reports/{ID}", headers=headers).status_code == 404
    assert (
        client.get(f"/api/v1/reports/{ID}/images", headers=headers).status_code == 404
    )
    assert (
        client.put(
            f"/api/v1/reports/{ID}/images/1", headers=headers, content=png_bytes()
        ).status_code
        == 404
    )
    assert not any(call.url.path.startswith("/storage/") for call in calls)


def test_photos_validate_and_resume_after_metadata_failure(report_api):
    client, _, state, headers = report_api
    assert create(client, headers).status_code == 201
    url = f"/api/v1/reports/{ID}/images/1"
    assert client.put(url, headers=headers, content=b"fake png").status_code == 415
    assert (
        client.put(
            url, headers=headers, content=b"0" * (5 * 1024 * 1024 + 1)
        ).status_code
        == 413
    )
    assert (
        client.put(
            f"/api/v1/reports/{ID}/images/4", headers=headers, content=png_bytes()
        ).status_code
        == 422
    )
    state["metadata_failure"] = True
    assert client.put(url, headers=headers, content=png_bytes()).status_code == 503
    assert state["object"] and not state["metadata"]
    assert client.get(f"/api/v1/reports/{ID}", headers=headers).status_code == 200
    state["metadata_failure"] = False
    assert client.put(url, headers=headers, content=png_bytes()).status_code == 201
    response = client.get(f"/api/v1/reports/{ID}/images", headers=headers)
    assert response.status_code == 200
    assert response.json()[0]["url"].startswith(
        PROJECT + "/storage/v1/object/sign/report-images/"
    )
    assert response.headers["cache-control"] == "no-store"


def test_normal_user_is_denied_all_moderation_endpoints(report_api):
    client, calls, _, headers = report_api
    for path in (
        "/dashboard/summary",
        "/reports",
        f"/reports/{ID}",
        f"/reports/{ID}/images",
    ):
        assert client.get(f"/api/v1/admin{path}", headers=headers).status_code == 403
    assert (
        client.post(
            f"/api/v1/admin/reports/{ID}/decision",
            headers=headers,
            json={"decision": "approve", "review_note": "Forbidden"},
        ).status_code
        == 403
    )
    assert client.get("/api/v1/admin/reports").status_code == 401
    assert all(
        call.url.path in ("/auth/v1/user", "/rest/v1/profiles") for call in calls
    )


@pytest.mark.parametrize(
    ("action", "status"), [("approve", "verified"), ("reject", "rejected")]
)
def test_admin_can_decide_once_and_owner_only_sees_status(report_api, action, status):
    client, calls, state, headers = report_api
    assert create(client, headers).status_code == 201
    state["role"] = "admin"
    assert (
        client.get("/api/v1/admin/dashboard/summary", headers=headers).json()[
            "pending_reports"
        ]
        == 1
    )
    result = client.get(
        f"/api/v1/admin/reports?facility_id={OTHER_ID}&limit=2&offset=1",
        headers=headers,
    )
    assert result.json()["data"][0]["image_count"] == 1
    assert calls[-1].url.params["facility_id"] == f"eq.{OTHER_ID}"
    assert calls[-1].url.params["limit"] == "2"
    url = f"/api/v1/admin/reports/{ID}/decision"
    assert (
        client.post(
            url, headers=headers, json={"decision": "unknown", "review_note": "Test"}
        ).status_code
        == 422
    )
    assert (
        client.post(
            url, headers=headers, json={"decision": "reject", "review_note": "  "}
        ).status_code
        == 422
    )
    body = {"decision": action, "review_note": "Review rationale"}
    assert client.post(url, headers=headers, json=body).json()["status"] == status
    assert client.post(url, headers=headers, json=body).status_code == 409
    details = client.get(f"/api/v1/admin/reports/{ID}", headers=headers).json()
    assert details["review"]["review_note"] == "Review rationale"
    assert details["review"]["reviewed_by"] == USER_ID
    state["role"] = "user"
    own = client.get(f"/api/v1/reports/{ID}", headers=headers).json()
    assert own["status"] == status and "review" not in own


def test_admin_evidence_uses_existing_short_lived_private_links(report_api):
    client, _, state, headers = report_api
    assert create(client, headers).status_code == 201
    assert (
        client.put(
            f"/api/v1/reports/{ID}/images/1", headers=headers, content=png_bytes()
        ).status_code
        == 201
    )
    state["role"] = "admin"
    response = client.get(f"/api/v1/admin/reports/{ID}/images", headers=headers)
    assert response.status_code == 200
    assert response.json()[0]["url"].startswith(
        PROJECT + "/storage/v1/object/sign/report-images/"
    )
    assert response.headers["cache-control"] == "no-store"


def test_publication_endpoints_require_admin(report_api):
    client, calls, _, headers = report_api
    for route in (
        "/publication-candidates",
        "/publications",
        f"/reports/{ID}/publication-preview",
    ):
        assert client.get(f"/api/v1/admin{route}", headers=headers).status_code == 403
    for action in ("publish", "dismiss-publication"):
        assert (
            client.post(
                f"/api/v1/admin/reports/{ID}/{action}",
                headers=headers,
                json={
                    "reason": "Unauthorized",
                    **(
                        {
                            "expected_version": "a" * 32,
                            "include_availability": True,
                            "measurement_keys": [],
                        }
                        if action == "publish"
                        else {}
                    ),
                },
            ).status_code
            == 403
        )
    assert not any("/rpc/" in request.url.path for request in calls)


def test_publication_preview_and_selected_fields(report_api):
    client, _, state, headers = report_api
    state["role"] = "admin"
    assert (
        client.get("/api/v1/admin/publication-candidates", headers=headers).json()[
            "total"
        ]
        == 0
    )
    prefix = f"/api/v1/admin/reports/{ID}"
    preview = client.get(f"{prefix}/publication-preview", headers=headers).json()
    assert preview["proposed"]["measurements"] == {"width_cm": 120}
    payload = {
        "reason": "Reviewed measurements",
        "expected_version": preview["version"],
        "include_availability": True,
        "measurement_keys": ["width_cm"],
    }
    assert (
        client.post(
            f"{prefix}/publish",
            headers=headers,
            json=payload | {"facility_id": OTHER_ID},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"{prefix}/publish",
            headers=headers,
            json=payload | {"measurement_keys": ["free_form"]},
        ).status_code
        == 422
    )
    assert (
        client.post(f"{prefix}/publish", headers=headers, json=payload).json()[
            "publication_status"
        ]
        == "published"
    )
    assert (
        client.post(f"{prefix}/publish", headers=headers, json=payload).status_code
        == 409
    )


def test_publication_dismissal_requires_reason(report_api):
    client, _, state, headers = report_api
    state["role"] = "admin"
    route = f"/api/v1/admin/reports/{ID}/dismiss-publication"
    assert client.post(route, headers=headers, json={"reason": " "}).status_code == 422
    assert (
        client.post(
            route, headers=headers, json={"reason": "Needs more evidence"}
        ).json()["publication_status"]
        == "dismissed"
    )
