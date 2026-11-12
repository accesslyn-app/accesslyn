import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.api.facility_quality import Offset, PageSize, Reason
from app.api.facility_reconciliation import Priority, Status, one
from app.api.integration_acceptance import evidence, run_record
from app.api.readiness import throttle
from app.api.routes import AdminCaller, SupabaseClient
from app.api.scoring_reviews import rows
from app.facilities.reconciliation_analytics import (
    POLICY,
    aging,
    case_filter,
    consistency,
    summarize,
)
from app.integration.consistency import report
from app.scoring.readiness import canonical, digest

router = APIRouter(
    prefix="/api/v1/admin", tags=["reconciliation analytics and readiness"]
)
ROOT = "/facility-reconciliation"
READY = "/demonstration-readiness"
READINESS_POLICY = "demonstration-readiness-1.1.0"
REPORTS = "demonstration_readiness_reports"
SCENARIOS = Path(__file__).parents[1] / "integration" / "reconciliation_scenarios.json"


def filters(
    facility_id: UUID | None = None,
    status: Status | None = None,
    priority: Priority | None = None,
    assigned_to: UUID | None = None,
    created_from: AwareDatetime | None = None,
    created_before: AwareDatetime | None = None,
    rule_code: Annotated[str | None, Query(max_length=64)] = None,
    outcome: Literal["approved", "rejected", "needs_revision", "verified", "unverified"]
    | None = None,
):
    if created_from and created_before and created_from >= created_before:
        raise HTTPException(422, "Start must precede the end of the reporting window.")
    return locals()


Filters = Annotated[dict, Depends(filters)]


class Acknowledgment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: Reason


class SaveReport(BaseModel):
    model_config = ConfigDict(extra="forbid")
    input_fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")
    acceptance_run_id: UUID | None = None


async def source(caller, supabase, include_integration=False):
    throttle(caller.identity.id, "read")
    response = await supabase.request(
        "POST",
        "/rest/v1/rpc/reconciliation_readiness_source",
        caller.token,
        json={"include_integration": include_integration},
    )
    if not response.is_success:
        raise HTTPException(
            503, "Reconciliation source is unavailable or exceeds capacity."
        )
    return response.json()


async def action(kind, payload, caller, supabase):
    throttle(caller.identity.id, "write")
    response = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/reconciliation_readiness_action",
        json={
            "p_actor": str(caller.identity.id),
            "p_action": kind,
            "p_payload": payload,
        },
    )
    code = response.status_code
    if not response.is_success:
        raise HTTPException(
            code if code in {403, 404, 409} else 422 if code == 400 else 503,
            "The record changed. Refresh and review it again."
            if code == 409
            else "The operation could not be completed.",
        )
    return response.json()


def page(data, limit, offset):
    return {"data": data[offset : offset + limit], "total": len(data)}


@router.get(ROOT + "/analytics")
async def analytics(caller: AdminCaller, supabase: SupabaseClient, query: Filters):
    data = await source(caller, supabase)
    now = datetime.now(UTC)
    return {
        "policy_version": POLICY,
        "evaluated_at": now.isoformat(),
        "filters": query,
        "metrics": summarize(data, case_filter(data, query), now),
    }


@router.get(ROOT + "/aging")
async def aging_queue(
    caller: AdminCaller,
    supabase: SupabaseClient,
    query: Filters,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    data = await source(caller, supabase)
    now = datetime.now(UTC)
    aged = [aging(row, now) for row in case_filter(data, query)]
    levels = {"critical": 0, "warning": 1, "none": 2, "not_applicable": 3}
    aged.sort(key=lambda row: (levels[row["level"]], -row["age_days"], row["id"]))
    return {
        "policy_version": POLICY,
        "evaluated_at": now.isoformat(),
        **page(aged, limit, offset),
    }


@router.get(ROOT + "/escalations")
async def escalations(
    caller: AdminCaller,
    supabase: SupabaseClient,
    query: Filters,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    data = await source(caller, supabase)
    cases = {row["id"]: row for row in case_filter(data, query)}
    return page(
        [
            event
            | {
                "case_status": cases[event["case_id"]]["status"],
                "facility_name": cases[event["case_id"]]["facility_name"],
            }
            for event in data["escalations"]
            if event["case_id"] in cases
        ],
        limit,
        offset,
    )


@router.post(ROOT + "/escalations/evaluate")
async def evaluate_escalations(caller: AdminCaller, supabase: SupabaseClient):
    return await action("evaluate", {}, caller, supabase)


@router.post(ROOT + "/escalations/{event_id}/acknowledge")
async def acknowledge(
    event_id: UUID, body: Acknowledgment, caller: AdminCaller, supabase: SupabaseClient
):
    return await action(
        "acknowledge",
        {"event_id": str(event_id), "reason": body.reason},
        caller,
        supabase,
    )


@router.get(ROOT + "/consistency")
async def correction_checks(
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    data = await source(caller, supabase, True)
    return page(
        consistency(data["reconciliation"], data["integration"], datetime.now(UTC)),
        limit,
        offset,
    )


def readiness_value(data, run, now):
    attestations = evidence() | {
        "day25": {"status": "pending", "reference": "Owner walkthrough pending"}
    }
    scenario_evidence = json.loads(SCENARIOS.read_text())
    original = report(data["integration"], run, attestations, now)
    checks = consistency(data["reconciliation"], data["integration"], now)
    blockers = list(original["blockers"])
    blockers.append(
        {"code": "ACCEPTANCE_PENDING", "source": "day25", "severity": "blocking"}
    )
    blockers.extend(
        {"code": row["code"], "source": row["source"], "severity": "blocking"}
        for row in checks
        if row["severity"] == "blocking"
    )
    if any(
        row["status"] != "passed"
        for row in scenario_evidence["scenarios"]
        + scenario_evidence["original_isolated"]
    ):
        blockers.append(
            {
                "code": "INTEGRATION_SCENARIOS_NOT_PASSED",
                "source": "day26",
                "severity": "blocking",
            }
        )
    metrics = summarize(data["reconciliation"], data["reconciliation"]["cases"], now)
    inputs = {
        "policy_version": READINESS_POLICY,
        "source_fingerprint": data["fingerprint"],
        "baseline_readiness_fingerprint": original["input_fingerprint"],
        "attestations": attestations,
        "scenario_evidence": scenario_evidence,
        "reconciliation_metrics": metrics,
        "correction_findings": checks,
        "acceptance_run_id": run["id"] if run else None,
    }
    return original | {
        "policy_version": READINESS_POLICY,
        "source_fingerprint": data["fingerprint"],
        "input_fingerprint": digest(inputs),
        "status": "blocked" if blockers else original["status"],
        "blockers": blockers,
        "findings": original["findings"] + checks,
        "reconciliation_metrics": metrics,
        "provenance": inputs
        | {"scoring_model": "demo-1.0.0", "schema_migrations": "001–022"},
    }


async def preview_value(caller, supabase, run_id=None):
    data = await source(caller, supabase, True)
    run_id = run_id or data.get("latest_acceptance_run_id")
    run = await run_record(run_id, caller, supabase) if run_id else None
    return readiness_value(data, run, datetime.now(UTC))


@router.get(READY + "/preview")
async def preview(
    caller: AdminCaller, supabase: SupabaseClient, acceptance_run_id: UUID | None = None
):
    return await preview_value(caller, supabase, acceptance_run_id)


@router.post(READY + "/reports")
async def save(body: SaveReport, caller: AdminCaller, supabase: SupabaseClient):
    value = await preview_value(caller, supabase, body.acceptance_run_id)
    if body.input_fingerprint != value["input_fingerprint"]:
        raise HTTPException(409, "Readiness inputs changed. Refresh the preview.")
    return await action(
        "report", {"canonical_manifest": canonical(value)}, caller, supabase
    )


@router.get(READY + "/reports")
async def history(
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    return {
        "data": await rows(
            REPORTS,
            caller,
            supabase,
            policy_version=f"eq.{READINESS_POLICY}",
            limit=limit,
            offset=offset,
            select="id,created_at,source_fingerprint,input_fingerprint,manifest_sha256,policy_version",
            order="created_at.desc,id.desc",
        )
    }


@router.get(READY + "/reports/{report_id}")
async def detail(report_id: UUID, caller: AdminCaller, supabase: SupabaseClient):
    value = await one(REPORTS, report_id, caller, supabase)
    if value["policy_version"] != READINESS_POLICY:
        raise HTTPException(404, "Readiness report not found.")
    run_id = value["manifest"]["provenance"].get("acceptance_run_id")
    current = await preview_value(caller, supabase, run_id)
    stale = value["input_fingerprint"] != current["input_fingerprint"]
    return value | {
        "stale": stale,
        "stale_reason": "READINESS_INPUT_STALE" if stale else None,
    }
