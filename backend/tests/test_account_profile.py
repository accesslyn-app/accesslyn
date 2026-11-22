from io import BytesIO
from types import SimpleNamespace
from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.api.account_profile import normalize_avatar
from app.api.routes import VerifiedRequest, authenticate, get_supabase
from app.core.config import Settings
from app.main import create_app
from app.schemas.account import Identity

OWNER = "d3100000-0000-4000-8000-000000000001"
OTHER = "d3100000-0000-4000-8000-000000000002"
ROW = {
    "id": OWNER,
    "full_name": "Test Member",
    "role": "user",
    "bio": "",
    "avatar_path": None,
    "created_at": "2026-11-01T12:00:00+00:00",
    "updated_at": "2026-11-01T12:00:00+00:00",
}


@pytest.fixture
def account():
    state = {"row": dict(ROW), "fail_save": False, "fail_count": False}
    calls = []

    async def request(method, path, token, **options):
        assert token == "owner-token"
        calls.append((method, path, options))
        if path == "/rest/v1/profiles":
            assert options["params"]["id"] == f"eq.{OWNER}"
            if method == "GET":
                return httpx.Response(200, json=[state["row"]])
            assert options["params"]["updated_at"] == f"eq.{state['row']['updated_at']}"
            if state["fail_save"]:
                return httpx.Response(200, json=[])
            state["row"] |= options["json"]
            state["row"]["updated_at"] = "2026-11-02T12:00:00+00:00"
            return httpx.Response(200, json=[state["row"]])
        if path == "/rest/v1/accessibility_reports":
            assert options["params"]["user_id"] == f"eq.{OWNER}"
            return (
                httpx.Response(503)
                if state["fail_count"]
                else httpx.Response(
                    200, json=[{"id": "report"}], headers={"Content-Range": "0-0/7"}
                )
            )
        if path.startswith("/storage/v1/object/sign/"):
            return httpx.Response(
                200,
                json={
                    "signedURL": path.removeprefix("/storage/v1")
                    + "?token=private-signed"
                },
            )
        if path.startswith("/storage/v1/object/profile-avatars"):
            return httpx.Response(200, json={})
        raise AssertionError(path)

    service = SimpleNamespace(
        request=request,
        settings=Settings(_env_file=None, supabase_url="https://example.supabase.co"),
    )
    app = create_app(Settings(_env_file=None))
    caller = VerifiedRequest(Identity(id=UUID(OWNER)), "owner-token")
    app.dependency_overrides[authenticate] = lambda: caller
    app.dependency_overrides[get_supabase] = lambda: service
    with TestClient(app) as client:
        yield client, state, calls


def photo():
    out = BytesIO()
    image = Image.new("RGB", (640, 480), "purple")
    exif = Image.Exif()
    exif[270] = "private metadata"
    image.save(out, "JPEG", exif=exif)
    return out.getvalue()


def test_avatar_is_square_and_source_metadata_is_removed():
    normalized = normalize_avatar(photo())
    with Image.open(BytesIO(normalized)) as image:
        assert image.size == (512, 512)
        assert image.format == "JPEG"
        assert not image.getexif()


def test_profile_count_is_owner_scoped_and_dates_are_returned(account):
    client, _, _ = account
    response = client.get("/api/v1/users/me/account")
    assert response.status_code == 200
    assert response.json()["contribution_count"] == 7
    assert response.json()["created_at"].startswith("2026-11-01")
    assert response.json()["avatar_url"] is None


def test_edit_is_limited_to_name_and_bio_and_checks_version(account):
    client, state, _ = account
    form = {
        "full_name": " New Name ",
        "bio": " Hello ",
        "expected_updated_at": ROW["updated_at"],
    }
    for extra in ({"role": "admin"}, {"id": OTHER}, {"avatar_path": "forged"}):
        assert (
            client.patch("/api/v1/users/me/account", json=form | extra).status_code
            == 422
        )
    for bad in ({"full_name": " "}, {"bio": "x" * 281}, {"full_name": "line\nbreak"}):
        assert (
            client.patch("/api/v1/users/me/account", json=form | bad).status_code == 422
        )
    response = client.patch("/api/v1/users/me/account", json=form)
    assert response.status_code == 200
    assert state["row"]["full_name"] == "New Name" and state["row"]["bio"] == "Hello"
    assert client.patch("/api/v1/users/me/account", json=form).status_code == 409


def test_other_owner_response_is_rejected(account):
    client, state, _ = account
    state["row"]["id"] = OTHER
    assert client.get("/api/v1/users/me/account").status_code == 503


def test_avatar_upload_replace_remove_and_failed_save_cleanup(account):
    client, state, calls = account
    response = client.put("/api/v1/users/me/avatar", content=photo())
    assert response.status_code == 200
    assert response.json()["has_avatar"]
    assert response.json()["avatar_url"].startswith(
        "https://example.supabase.co/storage/v1/object/sign/profile-avatars/"
    )
    first = state["row"]["avatar_path"]
    assert first.startswith(OWNER + "/")
    assert client.put("/api/v1/users/me/avatar", content=photo()).status_code == 200
    assert state["row"]["avatar_path"] != first
    assert any(
        method == "DELETE" and options["json"]["prefixes"] == [first]
        for method, _, options in calls
    )
    assert client.post("/api/v1/users/me/avatar/remove").json()["has_avatar"] is False
    state["fail_save"] = True
    assert client.put("/api/v1/users/me/avatar", content=photo()).status_code == 409
    assert calls[-1][0] == "DELETE"


def test_invalid_oversize_and_unavailable_count(account):
    client, state, calls = account
    assert client.put("/api/v1/users/me/avatar", content=b"invalid").status_code == 415
    assert (
        client.put(
            "/api/v1/users/me/avatar", content=b"x" * (2 * 1024 * 1024 + 1)
        ).status_code
        == 413
    )
    assert not any(path.startswith("/storage/") for _, path, _ in calls)
    state["fail_count"] = True
    assert client.get("/api/v1/users/me/account").json()["contribution_count"] is None
