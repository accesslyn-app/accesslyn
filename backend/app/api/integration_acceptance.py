import asyncio
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from app.api.readiness import attestations, throttle
from app.api.routes import AdminCaller, SupabaseClient
from app.api.scoring_reviews import rows
from app.facilities.quality import POLICY as QUALITY_POLICY
from app.integration.consistency import check, report
from app.integration.scenarios import catalog, execute
from app.scoring.readiness import canonical

router = APIRouter(
    prefix="/api/v1/admin/integration-acceptance",
    tags=["original Day23 integration acceptance"],
)
_lock = asyncio.Lock()
BASELINE = "b6315ca7f8cfe95004f71475e5a9151b21c71bc4"  # Replaced with full catch-up base SHA in version-controlled evidence.


def evidence():
    return attestations() | {
        "day22": {
            "status": "pending",
            "reference": "No separate owner confirmation recorded",
        },
        "regressions": {"backend": 263, "app": 84, "baseline": BASELINE},
        "schema_migrations": "001-020 (020 introduced by this milestone)",
        "quality_policy": QUALITY_POLICY,
    }


async def source(caller, supabase):
    throttle(caller.identity.id, "read")
    r = await supabase.request(
        "POST", "/rest/v1/rpc/integration_source", caller.token, json={}
    )
    if not r.is_success:
        raise HTTPException(
            503, "Integration source unavailable or exceeds supported scope."
        )
    return r.json()


async def action(kind, payload, caller, supabase):
    throttle(caller.identity.id, "write")
    r = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/integration_acceptance_action",
        json={
            "p_actor": str(caller.identity.id),
            "p_action": kind,
            "p_payload": payload,
        },
    )
    if not r.is_success:
        raise HTTPException(
            r.status_code
            if r.status_code in {403, 404, 409}
            else 422
            if r.status_code == 400
            else 503,
            "Sources changed. Refresh the assessment."
            if r.status_code == 409
            else "Acceptance evidence could not be saved.",
        )
    return r.json()


class RunInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: UUID
    confirmed: bool = Field(strict=True)


class PreviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    acceptance_run_id: UUID | None = None


class ReportInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    input_fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")
    acceptance_run_id: UUID | None = None


async def run_record(run_id, caller, supabase):
    found = await rows(
        "integration_acceptance_runs",
        caller,
        supabase,
        id=f"eq.{run_id}",
        select="*",
        limit=1,
    )
    if not found:
        raise HTTPException(404, "Acceptance run not found.")
    results = await rows(
        "integration_acceptance_results",
        caller,
        supabase,
        run_id=f"eq.{run_id}",
        select="*",
        order="scenario_id.asc",
        limit=20,
    )
    return found[0] | {"results": results}


async def preview_value(caller, supabase, run_id=None):
    run = await run_record(run_id, caller, supabase) if run_id else None
    return report(await source(caller, supabase), run, evidence(), datetime.now(UTC))


@router.get("/scenarios")
async def scenarios(caller: AdminCaller, supabase: SupabaseClient):
    return {
        "data": catalog(),
        "execution_enabled": supabase.settings.integration_acceptance_enabled,
        "environment": "synthetic_in_process",
        "database_scenarios": "blocked until designated isolated database driver is configured",
    }


@router.post("/preview")
async def preview(
    caller: AdminCaller, supabase: SupabaseClient, body: PreviewInput | None = None
):
    return await preview_value(
        caller, supabase, body.acceptance_run_id if body else None
    )


@router.get("/consistency")
async def consistency(
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
):
    data = await source(caller, supabase)
    return {
        "source_fingerprint": data["fingerprint"],
        "data": check(data)[offset : offset + limit],
        "total": len(check(data)),
        "limit": limit,
        "offset": offset,
    }


@router.post("/runs")
async def create_run(body: RunInput, caller: AdminCaller, supabase: SupabaseClient):
    if not body.confirmed:
        raise HTTPException(422, "Confirm isolated synthetic execution.")
    if not supabase.settings.integration_acceptance_enabled:
        raise HTTPException(
            422, "Isolated synthetic acceptance runner is disabled in this environment."
        )
    if _lock.locked():
        raise HTTPException(409, "An isolated acceptance run is already executing.")
    async with _lock:
        result = await asyncio.to_thread(execute)
        value = await action(
            "run",
            result
            | {
                "request_id": str(body.request_id),
                "baseline_commit": BASELINE,
                "environment": "synthetic_in_process",
            },
            caller,
            supabase,
        )
    return JSONResponse(value, status_code=201 if value["created"] else 200)


@router.get("/runs")
async def runs(
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
):
    return {
        "data": await rows(
            "integration_acceptance_runs",
            caller,
            supabase,
            select="*",
            order="started_at.desc,id.desc",
            limit=limit,
            offset=offset,
        )
    }


@router.get("/runs/{run_id}")
async def detail_run(run_id: UUID, caller: AdminCaller, supabase: SupabaseClient):
    return await run_record(run_id, caller, supabase)


@router.post("/readiness-reports")
async def save_report(body: ReportInput, caller: AdminCaller, supabase: SupabaseClient):
    value = await preview_value(caller, supabase, body.acceptance_run_id)
    if value["input_fingerprint"] != body.input_fingerprint:
        raise HTTPException(409, "Assessment inputs changed. Refresh the preview.")
    return await action(
        "report",
        {
            "source_fingerprint": value["source_fingerprint"],
            "canonical_manifest": canonical(value),
        },
        caller,
        supabase,
    )


@router.get("/readiness-reports")
async def reports(
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
):
    data = await rows(
        "demonstration_readiness_reports",
        caller,
        supabase,
        select="id,policy_version,input_fingerprint,source_fingerprint,created_at,manifest_sha256",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )
    current = await source(caller, supabase)
    return {
        "data": [
            {**r, "stale": r["source_fingerprint"] != current["fingerprint"]}
            for r in data
        ]
    }


@router.get("/readiness-reports/{report_id}")
async def detail_report(report_id: UUID, caller: AdminCaller, supabase: SupabaseClient):
    found = await rows(
        "demonstration_readiness_reports",
        caller,
        supabase,
        id=f"eq.{report_id}",
        select="*",
        limit=1,
    )
    if not found:
        raise HTTPException(404, "Demonstration readiness report not found.")
    value = found[0]
    current = await source(caller, supabase)
    return value | {
        "stale": value["source_fingerprint"] != current["fingerprint"]
        or value["manifest"]["provenance"]["attestations"] != evidence()
    }
