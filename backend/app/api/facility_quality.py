from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.api.readiness import throttle
from app.api.routes import AdminCaller, SupabaseClient
from app.api.scoring_reviews import rows
from app.facilities.quality import evaluate

router = APIRouter(
    prefix="/api/v1/admin/facility-quality", tags=["facility data quality"]
)
PageSize = Annotated[int, Query(ge=1, le=50)]
Offset = Annotated[int, Query(ge=0, le=10000)]
Reason = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
]


class RunInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    input_fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")
    request_id: UUID
    confirmed: bool = Field(strict=True)


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: int = Field(strict=True, ge=1)
    reason: Reason
    confirmed: bool = Field(False, strict=True)


class Reevaluate(RunInput):
    expected_version: int = Field(strict=True, ge=1)
    reason: Reason


async def source(caller, supabase):
    throttle(caller.identity.id, "read")
    response = await supabase.request(
        "POST", "/rest/v1/rpc/facility_quality_source", caller.token, json={}
    )
    if not response.is_success:
        raise HTTPException(
            503,
            "Directory quality source unavailable or exceeds the 200-record evaluation limit.",
        )
    return response.json()


async def action(kind, payload, caller, supabase, finding_id=None):
    throttle(caller.identity.id, "write")
    response = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/facility_quality_action",
        json={
            "p_actor": str(caller.identity.id),
            "p_action": kind,
            "p_id": str(finding_id) if finding_id else None,
            "p_payload": payload,
        },
    )
    if not response.is_success:
        code = response.status_code
        raise HTTPException(
            code if code in {403, 404, 409} else 422 if code == 400 else 503,
            "Directory or finding changed. Refresh and review before trying again."
            if code == 409
            else "Quality action could not be completed.",
        )
    return response.json()


async def result_for(body, caller, supabase):
    if not body.confirmed:
        raise HTTPException(422, "Confirm quality evaluation.")
    result = evaluate(await source(caller, supabase))
    if result["input_fingerprint"] != body.input_fingerprint:
        raise HTTPException(409, "Directory changed. Run a fresh preview.")
    return result | {"request_id": str(body.request_id)}


async def hydrate(data, caller, supabase):
    current = {f["id"]: f for f in (await source(caller, supabase))["facilities"]}
    return [
        {
            **f,
            "facility": current.get(f["facility_id"]),
            "candidate": current.get(f["candidate_facility_id"]),
            "stale": current.get(f["facility_id"], {}).get("management_version")
            != f["facility_version"]
            or (
                f["candidate_facility_id"] is not None
                and current.get(f["candidate_facility_id"], {}).get(
                    "management_version"
                )
                != f["candidate_version"]
            ),
        }
        for f in data
    ]


@router.post("/preview")
async def preview(caller: AdminCaller, supabase: SupabaseClient):
    return evaluate(await source(caller, supabase))


@router.post("/runs")
async def run(body: RunInput, caller: AdminCaller, supabase: SupabaseClient):
    value = await action(
        "run", await result_for(body, caller, supabase), caller, supabase
    )
    return JSONResponse(value, status_code=201 if value["created"] else 200)


@router.get("/runs")
async def runs(
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    return {
        "data": await rows(
            "facility_quality_runs",
            caller,
            supabase,
            select="*",
            order="created_at.desc,id.desc",
            limit=limit,
            offset=offset,
        )
    }


@router.get("/runs/{run_id}")
async def run_detail(
    run_id: UUID,
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    run = await rows(
        "facility_quality_runs",
        caller,
        supabase,
        id=f"eq.{run_id}",
        select="*",
        limit=1,
    )
    if not run:
        raise HTTPException(404, "Quality run not found.")
    data = await rows(
        "facility_quality_findings",
        caller,
        supabase,
        run_id=f"eq.{run_id}",
        select="*",
        order="id.asc",
        limit=limit,
        offset=offset,
    )
    return {"run": run[0], "data": await hydrate(data, caller, supabase)}


@router.get("/findings")
async def findings(
    caller: AdminCaller,
    supabase: SupabaseClient,
    status: Literal["open", "acknowledged", "dismissed", "superseded"] | None = None,
    severity: Literal["high", "medium", "low"] | None = None,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    filters = {
        k: f"eq.{v}" for k, v in {"status": status, "severity": severity}.items() if v
    }
    data = await rows(
        "facility_quality_findings",
        caller,
        supabase,
        select="*",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
        **filters,
    )
    return {"data": await hydrate(data, caller, supabase)}


@router.get("/duplicates")
async def duplicates(
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    data = await rows(
        "facility_quality_findings",
        caller,
        supabase,
        select="*",
        candidate_facility_id="not.is.null",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )
    return {"data": await hydrate(data, caller, supabase)}


@router.get("/findings/{finding_id}")
async def detail(
    finding_id: UUID,
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    data = await rows(
        "facility_quality_findings",
        caller,
        supabase,
        id=f"eq.{finding_id}",
        select="*",
        limit=1,
    )
    if not data:
        raise HTTPException(404, "Quality finding not found.")
    events = await rows(
        "facility_quality_events",
        caller,
        supabase,
        finding_id=f"eq.{finding_id}",
        select="*",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )
    return {"finding": (await hydrate(data, caller, supabase))[0], "events": events}


@router.post("/findings/{finding_id}/acknowledge")
async def acknowledge(
    finding_id: UUID, body: Decision, caller: AdminCaller, supabase: SupabaseClient
):
    return await action(
        "acknowledge", body.model_dump(mode="json"), caller, supabase, finding_id
    )


@router.post("/findings/{finding_id}/dismiss")
async def dismiss(
    finding_id: UUID, body: Decision, caller: AdminCaller, supabase: SupabaseClient
):
    if not body.confirmed:
        raise HTTPException(422, "Confirm dismissal with a reason.")
    return await action(
        "dismiss", body.model_dump(mode="json"), caller, supabase, finding_id
    )


@router.post("/findings/{finding_id}/reevaluate")
async def reevaluate(
    finding_id: UUID, body: Reevaluate, caller: AdminCaller, supabase: SupabaseClient
):
    value = await result_for(body, caller, supabase)
    return await action(
        "reevaluate",
        value | {"expected_version": body.expected_version, "reason": body.reason},
        caller,
        supabase,
        finding_id,
    )


@router.get("/metrics")
async def metrics(caller: AdminCaller, supabase: SupabaseClient):
    response = await supabase.request(
        "POST", "/rest/v1/rpc/facility_quality_metrics", caller.token, json={}
    )
    if not response.is_success:
        raise HTTPException(503, "Quality metrics unavailable.")
    return response.json()
