from unittest.mock import AsyncMock, patch
from uuid import UUID

import httpx
import pytest
from pydantic import ValidationError
from test_api import OTHER_ID, USER_ID
from test_api import api as api  # noqa: PLC0414 - re-export the shared pytest fixture
from test_scoring_validation import FIXTURES, run

from app.api.scoring_reviews import Feedback
from app.scoring.reviews import Candidate, select_sample


def population():
    return [
        Candidate(
            id=UUID(int=100 + i),
            facility_id=UUID(int=1),
            calculated_at="2026-11-08T00:00:00Z",
            result=run(row),
            stale=i == 11,
            historical=i == 11,
        )
        for i, row in enumerate(FIXTURES)
        if i != 9
    ]


def test_reproducible_stratified_sampling_and_unavailable_evidence():
    candidates = population()
    manifest, items = select_sample(candidates, "day20", 12)
    assert (manifest, items) == select_sample(list(reversed(candidates)), "day20", 12)
    assert len(items) == len({i["score_snapshot_id"] for i in items}) == 11
    assert manifest["strata"]["REPEATED_CALCULATION"] == "unavailable"
    assert all(
        manifest["strata"][tag] == "selected"
        for tag in [
            "BOTH_PASS",
            "MIXED",
            "BOTH_FAIL",
            "UNKNOWN",
            "UNSUPPORTED",
            "INVALID_INPUT",
            "STALE",
            "HISTORICAL",
        ]
    )
    assert all(i["source_kind"] == "authorized_facility" for i in items)
    assert select_sample(candidates, "another-seed", 12)[1] != items


def test_duplicate_population_rejected_and_small_sample_honest():
    candidates = population()
    with pytest.raises(ValueError):
        select_sample(candidates + [candidates[0]], "seed", 12)
    manifest, items = select_sample(candidates, "seed", 1)
    assert len(items) == 1 and "not_selected" in manifest["strata"].values()
    manifest, items = select_sample([], "seed", 12)
    assert not items and all(
        value == "unavailable" for value in manifest["strata"].values()
    )


@pytest.mark.parametrize(
    "change",
    [
        {"correctness": "approve"},
        {"issue_codes": ["PRIVATE_PHOTO"]},
        {"issue_codes": ["OTHER"]},
        {"correctness": "incorrect", "comment": " "},
        {"issue_codes": ["STALE_SNAPSHOT", "STALE_SNAPSHOT"]},
        {"expected_revision": -1},
        {"reviewer_id": USER_ID},
    ],
)
def test_feedback_rejects_invalid_or_forged_actor(change):
    payload = {
        "correctness": "uncertain",
        "explanation_quality": "clear",
        "coverage_assessment": "appropriate",
        "issue_codes": [],
        "comment": "",
        "expected_revision": 0,
    } | change
    with pytest.raises(ValidationError):
        Feedback.model_validate(payload)


def test_all_review_endpoints_enforce_jwt_admin(api):
    client, _, _, headers = api
    root = "/api/v1/admin/scoring-reviews"
    for path in [
        "/batches",
        f"/batches/{OTHER_ID}",
        f"/batches/{OTHER_ID}/items",
        f"/batches/{OTHER_ID}/summary",
        f"/batches/{OTHER_ID}/evidence",
        f"/items/{OTHER_ID}",
    ]:
        assert client.get(root + path).status_code == 401
        assert client.get(root + path, headers=headers).status_code == 403
    for path in [
        "/batches",
        f"/batches/{OTHER_ID}/start",
        f"/batches/{OTHER_ID}/finalize",
        f"/batches/{OTHER_ID}/cancel",
        f"/items/{OTHER_ID}/feedback",
    ]:
        assert client.post(root + path, json={}).status_code == 401
        assert client.post(root + path, json={}, headers=headers).status_code == 403
    assert (
        client.patch(
            root + f"/items/{OTHER_ID}/assignment", json={}, headers=headers
        ).status_code
        == 403
    )


def test_create_review_sampling_and_jwt_identity(api):
    client, _, state, headers = api
    state["role"] = "admin"
    path = "/api/v1/admin/scoring-reviews/batches"
    payload = {"title": "Review", "selection_seed": "test"}
    assert client.post(path, headers=headers, json=payload).status_code == 409
    state["review_candidates"] = [c.model_dump(mode="json") for c in population()]
    with patch(
        "app.db.supabase.Supabase.worker_request",
        new_callable=AsyncMock,
        return_value=httpx.Response(200, json={"batch_id": OTHER_ID}),
    ) as write:
        response = client.post(path, headers=headers, json=payload)
        assert response.status_code == 201
        sent = write.await_args.kwargs["json"]
        assert sent["p_actor"] == USER_ID and sent["p_action"] == "create"
        assert len(sent["p_payload"]["items"]) == 11
    assert (
        client.post(
            path,
            headers=headers,
            json=payload | {"scoring_model_version": "demo-2.0.0"},
        ).status_code
        == 422
    )


def test_feedback_revision_and_controlled_errors(api):
    client, _, state, headers = api
    state["role"] = "admin"
    path = f"/api/v1/admin/scoring-reviews/items/{OTHER_ID}/feedback"
    payload = {
        "correctness": "correct",
        "explanation_quality": "clear",
        "coverage_assessment": "appropriate",
        "issue_codes": [],
        "comment": "Synthetic review",
        "expected_revision": 2,
    }
    with patch(
        "app.db.supabase.Supabase.worker_request", new_callable=AsyncMock
    ) as write:
        for status in [403, 404, 409, 429, 400, 503]:
            write.return_value = httpx.Response(status, json={})
            assert client.post(path, headers=headers, json=payload).status_code == (
                422 if status == 400 else status
            )
        write.return_value = httpx.Response(200, json={"revision": 3})
        assert client.post(path, headers=headers, json=payload).status_code == 201
        assert write.await_args.kwargs["json"]["p_actor"] == USER_ID


def test_review_read_pages_and_missing_assigned_item(api):
    client, calls, state, headers = api
    state["role"] = "admin"
    root = "/api/v1/admin/scoring-reviews"
    batch = {
        "id": OTHER_ID,
        "title": "Test",
        "protocol_version": "review-1.0.0",
        "scoring_model_version": "demo-1.0.0",
        "selection_seed": "s",
        "selection_manifest": {},
        "status": "draft",
        "created_by": USER_ID,
        "created_at": "2026-11-08T00:00:00Z",
        "finalized_at": None,
    }
    state["scoring_review_batches"] = [batch]
    assert (
        client.get(root + "/batches", headers=headers).json()["data"][0]["id"]
        == OTHER_ID
    )
    assert client.get(root + f"/batches/{OTHER_ID}", headers=headers).status_code == 200
    assert (
        client.get(root + f"/batches/{OTHER_ID}/items", headers=headers).json()["data"]
        == []
    )
    assert client.get(root + f"/items/{OTHER_ID}", headers=headers).status_code == 404
    assert (
        client.get(root + f"/batches/{OTHER_ID}/evidence", headers=headers).status_code
        == 404
    )
    assert not any(r.url.path.endswith("scoring_review_action") for r in calls)


def test_simultaneous_finalization_contract_has_one_evidence_result(api):
    """Concurrent API contract with a serialized mock upstream, not a DB load test."""
    from concurrent.futures import ThreadPoolExecutor
    from threading import Lock

    client, _, state, headers = api
    state["role"] = "admin"
    lock = Lock()
    evidence = []

    async def upstream(_method, _path, **options):
        assert options["json"]["p_actor"] == USER_ID
        with lock:
            if evidence:
                return httpx.Response(409, json={})
            evidence.append(OTHER_ID)
        return httpx.Response(200, json={"evidence_id": OTHER_ID})

    def finalize(_):
        return client.post(
            f"/api/v1/admin/scoring-reviews/batches/{OTHER_ID}/finalize",
            headers=headers,
        )

    with (
        patch(
            "app.db.supabase.Supabase.worker_request",
            new_callable=AsyncMock,
            side_effect=upstream,
        ),
        ThreadPoolExecutor(max_workers=2) as pool,
    ):
        responses = list(pool.map(finalize, range(2)))
    assert sorted(r.status_code for r in responses) == [200, 409]
    assert evidence == [OTHER_ID]
