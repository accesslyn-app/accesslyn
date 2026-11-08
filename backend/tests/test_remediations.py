from unittest.mock import AsyncMock, patch

import httpx
import pytest
from pydantic import ValidationError
from test_api import OTHER_ID, USER_ID
from test_api import api as api  # noqa: PLC0414 - shared pytest fixture

from app.api.remediations import Create, Evidence, Resolution, Validation

BASE = {
    "source_feedback_id": OTHER_ID,
    "source_issue_code": "STALE_SNAPSHOT",
    "title": "Review stale context",
    "description": "Synthetic follow-up",
    "severity": "medium",
    "priority": "p2",
}


@pytest.mark.parametrize(
    "change",
    [
        {
            "evidence_type": "test_result",
            "reference": "https://example.com/private?token=secret",
        },
        {"evidence_type": "documentation", "reference": "doc:docs/../private.md"},
        {"evidence_type": "commit_reference", "reference": "pr:1"},
        {
            "evidence_type": "test_result",
            "reference": "test:foo",
            "submitted_by": USER_ID,
        },
        {
            "evidence_type": "test_result",
            "reference": "test:foo",
            "expected_version": True,
        },
    ],
)
def test_invalid_evidence_references_or_forged_actor(change):
    with pytest.raises(ValidationError):
        Evidence.model_validate(
            {"expected_version": 1, "description": "Synthetic check"} | change
        )


@pytest.mark.parametrize(
    ("kind", "reference"),
    [
        ("test_result", "test:tests/test_scoring.py"),
        ("commit_reference", "commit:" + "a" * 40),
        ("pull_request", "pr:18"),
        ("documentation", "doc:docs/scoring/SCORING_MODEL.md"),
        ("manual_verification", "manual:android-check-1"),
    ],
)
def test_supported_private_reference_identifiers(kind, reference):
    assert (
        Evidence(
            expected_version=1,
            evidence_type=kind,
            reference=reference,
            description="Observed synthetic result",
        ).reference
        == reference
    )


def test_case_resolution_and_validation_payloads_are_constrained():
    assert Create.model_validate(BASE).priority == "p2"
    with pytest.raises(ValidationError):
        Create.model_validate(BASE | {"source_batch_id": USER_ID})
    with pytest.raises(ValidationError):
        Resolution(
            expected_version=1,
            evidence_ids=[OTHER_ID, OTHER_ID],
            resolution_summary="Repeated",
        )
    with pytest.raises(ValidationError):
        Resolution(expected_version=1, evidence_ids=[], resolution_summary="Empty")
    with pytest.raises(ValidationError):
        Validation(
            expected_version=1, resolution_version=1, decision="accepted", reason=" "
        )


def test_remediation_endpoints_require_jwt_and_admin(api):
    client, _, _, headers = api
    root = "/api/v1/admin/remediations"
    for path in ["", "/metrics", f"/{OTHER_ID}", f"/{OTHER_ID}/events"]:
        assert client.get(root + path).status_code == 401
        assert client.get(root + path, headers=headers).status_code == 403
    for suffix in [
        "",
        f"/{OTHER_ID}/start",
        f"/{OTHER_ID}/evidence",
        f"/{OTHER_ID}/submit-resolution",
        f"/{OTHER_ID}/validate",
        f"/{OTHER_ID}/dismiss",
    ]:
        assert client.post(root + suffix, json={}).status_code == 401
        assert client.post(root + suffix, json={}, headers=headers).status_code == 403
    for suffix in ["assignment", "priority"]:
        assert (
            client.patch(
                f"{root}/{OTHER_ID}/{suffix}", json={}, headers=headers
            ).status_code
            == 403
        )


def test_create_forwards_only_jwt_actor_and_source_feedback(api):
    client, _, state, headers = api
    state["role"] = "admin"
    with patch(
        "app.db.supabase.Supabase.worker_request",
        new_callable=AsyncMock,
        return_value=httpx.Response(
            200, json={"case_id": OTHER_ID, "version": 1, "status": "open"}
        ),
    ) as write:
        r = client.post("/api/v1/admin/remediations", headers=headers, json=BASE)
        assert r.status_code == 201
        assert write.await_args.kwargs["json"]["p_actor"] == USER_ID
        assert (
            write.await_args.kwargs["json"]["p_payload"]["source_feedback_id"]
            == OTHER_ID
        )
    assert (
        client.post(
            "/api/v1/admin/remediations",
            headers=headers,
            json=BASE | {"owner_id": USER_ID},
        ).status_code
        == 422
    )


def test_lifecycle_conflicts_and_independence_errors_preserved(api):
    client, _, state, headers = api
    state["role"] = "admin"
    path = f"/api/v1/admin/remediations/{OTHER_ID}/validate"
    payload = {
        "expected_version": 5,
        "resolution_version": 1,
        "decision": "accepted",
        "reason": "Synthetic test passed",
    }
    with patch(
        "app.db.supabase.Supabase.worker_request", new_callable=AsyncMock
    ) as write:
        for status in [403, 404, 409, 400, 503]:
            write.return_value = httpx.Response(status, json={})
            assert client.post(path, headers=headers, json=payload).status_code == (
                422 if status == 400 else status
            )
        write.return_value = httpx.Response(
            200, json={"status": "resolved", "version": 6}
        )
        assert (
            client.post(path, headers=headers, json=payload).json()["status"]
            == "resolved"
        )
        assert write.await_args.kwargs["json"]["p_payload"]["resolution_version"] == 1


def test_filters_are_safe_and_metrics_route_precedes_case_route(api):
    client, calls, state, headers = api
    state["role"] = "admin"
    root = "/api/v1/admin/remediations"
    assert (
        client.get(
            root + "?status=open&priority=p2&severity=medium", headers=headers
        ).status_code
        == 200
    )
    assert client.get(root + "?status=public", headers=headers).status_code == 422
    assert client.get(root + "?offset=-1", headers=headers).status_code == 422
    assert client.get(root + "?owner_id=invalid", headers=headers).status_code == 422
    assert client.get(root + "/metrics", headers=headers).status_code == 200
    assert client.get(root + f"/{OTHER_ID}", headers=headers).status_code == 404
    request = next(r for r in calls if r.url.path == "/rest/v1/remediation_cases")
    assert request.url.params["status"] == "eq.open"
    assert request.url.params["order"] == "created_at.desc,id.desc"


def test_concurrent_assignment_contract_rejects_stale_version(api):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Lock

    client, _, state, headers = api
    state["role"] = "admin"
    lock = Lock()
    versions = [1]

    async def upstream(_method, _path, **options):
        with lock:
            if options["json"]["p_payload"]["expected_version"] != versions[0]:
                return httpx.Response(409, json={})
            versions[0] += 1
            return httpx.Response(200, json={"version": versions[0]})

    def assign(_):
        return client.patch(
            f"/api/v1/admin/remediations/{OTHER_ID}/assignment",
            headers=headers,
            json={"expected_version": 1, "owner_id": USER_ID},
        )

    with (
        patch(
            "app.db.supabase.Supabase.worker_request",
            new_callable=AsyncMock,
            side_effect=upstream,
        ),
        ThreadPoolExecutor(max_workers=2) as pool,
    ):
        responses = list(pool.map(assign, range(2)))
    assert sorted(r.status_code for r in responses) == [200, 409]
    assert versions == [2]


def test_detail_preserves_frozen_source_and_attempt_history(api):
    from test_scoring_validation import FIXTURES, inputs, run

    client, _, state, headers = api
    state["role"] = "admin"
    state["remediation_cases"] = [
        {
            "id": OTHER_ID,
            "source_batch_id": OTHER_ID,
            "source_review_item_id": OTHER_ID,
            "source_feedback_id": OTHER_ID,
            "source_evidence_id": OTHER_ID,
            "source_issue_code": "STALE_SNAPSHOT",
            "title": "Synthetic case",
            "description": "Historical context",
            "severity": "medium",
            "priority": "p2",
            "status": "ready_for_validation",
            "owner_id": USER_ID,
            "created_by": USER_ID,
            "version": 4,
            "created_at": "2026-11-08T00:00:00Z",
            "updated_at": "2026-11-08T00:00:00Z",
        }
    ]
    source = {
        "item_id": OTHER_ID,
        "result": run(FIXTURES[0]).model_dump(mode="json"),
        "published_input": inputs(FIXTURES[0]).model_dump(mode="json"),
        "feedback": {
            "id": OTHER_ID,
            "revision": 2,
            "comment": "Synthetic context",
            "issue_codes": ["STALE_SNAPSHOT"],
        },
    }
    state["scoring_review_evidence"] = [
        {"id": OTHER_ID, "manifest_sha256": "a" * 64, "manifest": {"items": [source]}}
    ]
    state["remediation_resolution_attempts"] = [
        {"id": OTHER_ID, "resolution_version": 1, "evidence_ids": [OTHER_ID]}
    ]
    response = client.get(f"/api/v1/admin/remediations/{OTHER_ID}", headers=headers)
    assert response.status_code == 200
    assert response.json()["source"] == source
    assert response.json()["source_explanation"]["coverage_threshold"] == 80
    assert response.json()["attempts"][0]["resolution_version"] == 1
    assert state["scoring_review_evidence"][0]["manifest"]["items"][0] == source
