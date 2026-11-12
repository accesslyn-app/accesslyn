"""Fixed MockTransport driver. No real network, credentials or application rows."""

import asyncio
import base64
import json
from time import time
from uuid import UUID

import httpx
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.db.supabase import Supabase


def empty_source():
    return {
        **{
            k: []
            for k in [
                "cases",
                "events",
                "attempts",
                "validations",
                "review_evidence",
                "escalations",
                "acknowledgments",
                "facilities",
                "public_map",
                "scores",
                "batches",
                "review_items",
                "quality_findings",
                "reports",
                "publications",
                "readiness_snapshots",
            ]
        },
        "security_controls": {
            "direct_facility_dml_revoked": True,
            "quality_rls": True,
            "report_rls": True,
        },
        "score_versions": {},
        "readiness_fingerprint": "a" * 64,
        "fingerprint": "b" * 64,
    }


def verify_api(role, preview=False):
    from app.main import create_app

    actor = str(UUID(int=2301))
    calls = []
    settings = Settings(
        _env_file=None,
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="synthetic",
        api_docs_enabled=True,
    )

    def upstream(request):
        calls.append(request.url.path)
        if request.url.path == "/auth/v1/user":
            return httpx.Response(
                200, json={"id": actor, "email": "synthetic@example.invalid"}
            )
        if request.url.path == "/rest/v1/profiles":
            return httpx.Response(
                200, json=[{"id": actor, "full_name": "Synthetic", "role": role}]
            )
        if request.url.path == "/rest/v1/rpc/integration_source":
            return httpx.Response(200, json=empty_source())
        raise AssertionError("Unapproved synthetic request")

    token = (
        "header."
        + base64.urlsafe_b64encode(
            json.dumps(
                {
                    "iss": "https://example.supabase.co/auth/v1",
                    "aud": "authenticated",
                    "exp": int(time()) + 300,
                    "sub": actor,
                }
            ).encode()
        )
        .decode()
        .rstrip("=")
        + ".signature"
    )
    transport = httpx.AsyncClient(transport=httpx.MockTransport(upstream))
    try:
        app = create_app(settings)
        with TestClient(app) as client:
            app.state.supabase = Supabase(transport, settings)
            if preview:
                response = client.post(
                    "/api/v1/admin/integration-acceptance/preview",
                    headers={"Authorization": "Bearer " + token},
                    json=None,
                )
                assert (
                    response.status_code == 200
                    and response.json()["status"] == "blocked"
                )
                assert not any(
                    p.endswith("/integration_acceptance_action") for p in calls
                )
            else:
                assert (
                    client.get(
                        "/api/v1/admin/integration-acceptance/scenarios"
                    ).status_code
                    == 401
                )
                assert (
                    client.get(
                        "/api/v1/admin/integration-acceptance/scenarios",
                        headers={"Authorization": "Bearer " + token},
                    ).status_code
                    == 403
                )
    finally:
        asyncio.run(transport.aclose())
