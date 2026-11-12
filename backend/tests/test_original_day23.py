import json
from copy import deepcopy
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from test_api import OTHER_ID
from test_api import api as api  # noqa: PLC0414

from app.api.integration_acceptance import evidence
from app.integration.consistency import check, report
from app.integration.isolated_api import empty_source
from app.integration.scenarios import catalog, execute
from app.scoring.readiness import canonical, digest

DEFINITIONS = json.loads(
    (Path(__file__).parent / "integration/scenarios/integration-1.0.0.json").read_text()
)


@pytest.fixture(scope="module")
def run_results():
    return execute()


@pytest.mark.parametrize("scenario", DEFINITIONS["scenarios"], ids=lambda s: s["id"])
def test_all_scenarios_have_explicit_reproducible_outcomes(scenario, run_results):
    actual = next(
        r for r in run_results["results"] if r["scenario_id"] == scenario["id"]
    )
    assert actual["status"] == scenario["expected_default_status"]
    if actual["status"] == "blocked":
        assert actual["reason_codes"] == ["ISOLATED_DATABASE_REQUIRED"]
    assert actual["actual"] and actual["expected"]


def test_repeat_execution_equivalent_and_no_false_pass(run_results):
    assert execute() == run_results and run_results["status"] == "blocked"
    assert sum(r["status"] == "passed" for r in run_results["results"]) == 14
    assert sum(r["status"] == "blocked" for r in run_results["results"]) == 6
    assert len(catalog()) == 20


def test_source_boundaries_and_reference_failures():
    s = empty_source()
    assert not check(s)
    s["public_map"] = [{"id": "missing"}]
    assert check(s)[0]["code"] == "PUBLIC_VISIBILITY_VIOLATION"
    s = empty_source()
    s["review_items"] = [
        {"id": "item", "score_snapshot_id": "missing", "batch_id": "missing"}
    ]
    assert check(s)[0]["code"] == "DANGLING_REFERENCE"
    s = empty_source()
    s["security_controls"]["direct_facility_dml_revoked"] = False
    assert check(s)[0]["severity"] == "blocking"


def test_stale_score_and_bad_review_hash():
    s = empty_source()
    s["facilities"] = [
        {"id": "facility", "status": "verified", "management_version": 1}
    ]
    s["scores"] = [
        {
            "id": "score",
            "facility_id": "facility",
            "source_version": "old",
            "input_fingerprint": "a",
            "result": {"input_fingerprint": "a"},
        }
    ]
    s["score_versions"] = {"facility": "new"}
    assert check(s)[0]["code"] == "STALE_SCORING_SNAPSHOT"
    s["batches"] = [{"id": "batch", "status": "finalized"}]
    s["review_evidence"] = [
        {
            "id": "review",
            "batch_id": "batch",
            "manifest": {},
            "canonical_manifest": "{}",
            "manifest_sha256": "0" * 64,
        }
    ]
    assert "REVIEW_EVIDENCE_HASH_MISMATCH" in {x["code"] for x in check(s)}


def test_report_pending_owners_no_mutation_and_stable_hash():
    s = empty_source()
    before = deepcopy(s)
    r = report(s, None, evidence())
    assert r["status"] == "blocked" and s == before
    assert {"day20", "day22"} <= {x["source"] for x in r["blockers"]}
    assert not r["deployment_allowed"] and not r["public_scoring_allowed"]
    assert digest(json.loads(canonical(r))) == digest(r)
    assert r["input_fingerprint"] == report(s, None, evidence())["input_fingerprint"]
    s["fingerprint"] = "c" * 64
    assert report(s, None, evidence())["input_fingerprint"] != r["input_fingerprint"]


@pytest.mark.parametrize(
    "method,path",
    [
        ("GET", "scenarios"),
        ("POST", "preview"),
        ("GET", "consistency"),
        ("POST", "runs"),
        ("GET", "runs"),
        ("GET", f"runs/{OTHER_ID}"),
        ("POST", "readiness-reports"),
        ("GET", "readiness-reports"),
        ("GET", f"readiness-reports/{OTHER_ID}"),
    ],
)
def test_every_acceptance_api_denies_member(api, method, path):
    client, _calls, _state, headers = api
    assert (
        client.request(
            method, "/api/v1/admin/integration-acceptance/" + path
        ).status_code
        == 401
    )
    assert (
        client.request(
            method, "/api/v1/admin/integration-acceptance/" + path, headers=headers
        ).status_code
        == 403
    )


def test_preview_never_writes_and_disabled_runner_fails_safe(api):
    client, _calls, state, headers = api
    state["role"] = "admin"
    with (
        patch(
            "app.api.integration_acceptance.source",
            AsyncMock(return_value=empty_source()),
        ),
        patch("app.db.supabase.Supabase.worker_request", AsyncMock()) as write,
    ):
        assert (
            client.post(
                "/api/v1/admin/integration-acceptance/preview", headers=headers, json={}
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/v1/admin/integration-acceptance/runs",
                headers=headers,
                json={"request_id": OTHER_ID, "confirmed": True},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/v1/admin/integration-acceptance/readiness-reports",
                headers=headers,
                json={"input_fingerprint": "0" * 64},
            ).status_code
            == 409
        )
        write.assert_not_called()


def test_enabled_runner_persists_only_metadata(api, run_results):
    client, _calls, state, headers = api
    state["role"] = "admin"
    client.app.state.supabase.settings.integration_acceptance_enabled = True
    with (
        patch("app.api.integration_acceptance.execute", return_value=run_results),
        patch(
            "app.db.supabase.Supabase.worker_request",
            AsyncMock(
                return_value=httpx.Response(
                    200,
                    json={
                        "created": True,
                        "run": {"id": OTHER_ID, "status": "blocked"},
                    },
                )
            ),
        ) as write,
    ):
        assert (
            client.post(
                "/api/v1/admin/integration-acceptance/runs",
                headers=headers,
                json={"request_id": OTHER_ID, "confirmed": True},
            ).status_code
            == 201
        )
        payload = write.call_args.kwargs["json"]
        assert (
            payload["p_action"] == "run"
            and payload["p_payload"]["environment"] == "synthetic_in_process"
        )
        assert (
            sum(r["status"] == "blocked" for r in payload["p_payload"]["results"]) == 6
        )
