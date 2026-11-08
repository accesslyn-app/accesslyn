import json
import time
from collections import OrderedDict, deque
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.api.remediations import Priority, Status
from app.api.routes import AdminCaller, SupabaseClient
from app.api.scoring_reviews import rows
from app.scoring.readiness import analytics, canonical, readiness

router = APIRouter(prefix="/api/v1/admin", tags=["internal readiness"])


_requests = OrderedDict()


def throttle(actor, kind):
    now = time.monotonic()
    key = (str(actor), kind)
    window = _requests.setdefault(key, deque())
    while window and window[0] <= now - 60:
        window.popleft()
    if len(window) >= (120 if kind == "read" else 20):
        raise HTTPException(429, "Too many assessment requests. Try again shortly.")
    window.append(now)
    _requests.move_to_end(key)
    while len(_requests) > 10000:
        _requests.popitem(last=False)


def attestations():
    return json.loads(
        (Path(__file__).parents[1] / "scoring/readiness_evidence.json").read_text()
    )


async def source_data(caller, supabase):
    throttle(caller.identity.id, "read")
    response = await supabase.request(
        "POST", "/rest/v1/rpc/readiness_source", caller.token, json={}
    )
    if not response.is_success:
        raise HTTPException(503, "Internal assessment data temporarily unavailable.")
    source = response.json()
    if sum(len(v) for v in source.values() if isinstance(v, list)) > 20000:
        raise HTTPException(
            503,
            "Internal assessment population exceeds supported size; narrow-scope processing required.",
        )
    return source


async def write(action, payload, caller, supabase):
    throttle(caller.identity.id, "write")
    response = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/readiness_action",
        json={
            "p_actor": str(caller.identity.id),
            "p_action": action,
            "p_payload": payload,
        },
    )
    if not response.is_success:
        code = response.status_code
        raise HTTPException(
            code if code in {403, 404, 409} else 422 if code == 400 else 503,
            "Assessment source changed; refresh."
            if code == 409
            else "Internal assessment action could not be completed.",
        )
    return response.json()


class SnapshotRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    input_fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")


class Acknowledgment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str = Field(min_length=1, max_length=1000)
    confirmed: bool


@router.get("/remediations/analytics")
async def report(caller: AdminCaller, supabase: SupabaseClient):
    value = analytics(await source_data(caller, supabase), datetime.now(UTC))
    return {k: v for k, v in value.items() if k != "cases"}


@router.get("/remediations/escalations")
async def queue(
    caller: AdminCaller,
    supabase: SupabaseClient,
    priority: Priority | None = None,
    status: Status | None = None,
    owner_id: UUID | None = None,
    min_age_hours: Annotated[float, Query(ge=0, le=1000000)] = 0,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
):
    source = await source_data(caller, supabase)
    report = analytics(source, datetime.now(UTC))
    cases = [
        c
        for c in report["cases"]
        if (not priority or c["priority"] == priority)
        and (not status or c["status"] == status)
        and (not owner_id or c["owner_id"] == str(owner_id))
        and c["age_hours"] >= min_age_hours
    ]
    cases.sort(key=lambda c: (c["priority"], -c["age_hours"], c["id"]))
    data = []
    for c in cases[offset : offset + limit]:
        events = [
            {
                **e,
                "acknowledged": any(
                    a["event_id"] == e["id"] for a in source["acknowledgments"]
                ),
            }
            for e in source["escalations"]
            if e["case_id"] == c["id"] and e["cycle"] == c["cycle"]
        ]
        data.append({**c, "escalations": events})
    return {
        "data": data,
        "total": len(cases),
        "policy_version": report["policy_version"],
        "calculated_at": report["calculated_at"],
    }


@router.post("/remediations/escalations/evaluate")
async def evaluate(caller: AdminCaller, supabase: SupabaseClient):
    return await write("evaluate", {}, caller, supabase)


@router.post("/remediations/escalations/{event_id}/acknowledge")
async def acknowledge(
    event_id: UUID, body: Acknowledgment, caller: AdminCaller, supabase: SupabaseClient
):
    if not body.confirmed or not body.reason.strip():
        raise HTTPException(422, "Confirm acknowledgment and provide a reason.")
    return await write(
        "acknowledge",
        {"event_id": str(event_id), "reason": body.reason.strip()},
        caller,
        supabase,
    )


async def current(caller, supabase):
    source = await source_data(caller, supabase)
    return readiness(source, analytics(source, datetime.now(UTC)), attestations())


@router.get("/readiness/preview")
async def preview(caller: AdminCaller, supabase: SupabaseClient):
    return await current(caller, supabase)


@router.post("/readiness/snapshots", status_code=201)
async def persist(body: SnapshotRequest, caller: AdminCaller, supabase: SupabaseClient):
    value = await current(caller, supabase)
    if body.input_fingerprint != value["input_fingerprint"]:
        raise HTTPException(409, "Readiness inputs changed. Refresh the preview.")
    return await write(
        "snapshot",
        {
            "source_fingerprint": value["source_fingerprint"],
            "canonical_manifest": canonical(value),
        },
        caller,
        supabase,
    )


@router.get("/readiness/snapshots")
async def history(
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
):
    data = await rows(
        "internal_readiness_snapshots",
        caller,
        supabase,
        select="id,policy_version,input_fingerprint,manifest_sha256,created_at",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )
    value = await current(caller, supabase)
    return {
        "data": [
            {**row, "stale": row["input_fingerprint"] != value["input_fingerprint"]}
            for row in data
        ]
    }


@router.get("/readiness/snapshots/{snapshot_id}")
async def detail(snapshot_id: UUID, caller: AdminCaller, supabase: SupabaseClient):
    data = await rows(
        "internal_readiness_snapshots",
        caller,
        supabase,
        id=f"eq.{snapshot_id}",
        select="*",
        limit=1,
    )
    if not data:
        raise HTTPException(404, "Readiness snapshot not found.")
    value = await current(caller, supabase)
    return {
        **data[0],
        "stale": data[0]["input_fingerprint"] != value["input_fingerprint"],
    }
