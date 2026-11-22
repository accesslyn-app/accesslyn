from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.api.routes import AdminCaller, SupabaseClient
from app.api.verification import current, unavailable
from app.db.reports import Reports, decode_rows
from app.ontology.engine import load_assets
from app.verification.assessment import EvidenceSnapshot, compare

router = APIRouter(prefix="/api/v1/admin", tags=["verification automation"])
JOBS = "/rest/v1/verification_jobs"
FIELDS = "id,report_id,status,attempt_count,available_at,worker_id,assessment_id,error_code,created_at,started_at,completed_at,retry_of_job_id"
Status = Literal["queued", "running", "completed", "failed", "dead_letter"]


class Job(BaseModel):
    id: UUID
    report_id: UUID
    status: Status
    attempt_count: int
    max_attempts: int = 3
    available_at: datetime
    worker_id: UUID | None
    retry_of_job_id: UUID | None = None
    assessment_id: UUID | None
    error_code: str | None
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None


class JobPage(BaseModel):
    data: list[Job]


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int = Field(25, ge=1, le=25)
    offset: int = Field(0, ge=0, le=10000)
    dry_run: Literal[True] = True


class BatchResult(BaseModel):
    eligible_count: int
    enqueued_count: int
    skipped_count: int
    dry_run: Literal[True] = True


class Summary(BaseModel):
    configured_enabled: bool
    execution_mode: Literal["continuous", "on_demand"] = "continuous"
    health: Literal["online", "stale", "offline", "disabled"]
    last_heartbeat_at: datetime | None
    heartbeat_age_seconds: float | None
    active_workers: int
    enqueue_configured: bool
    dry_run: Literal[True] = True
    queued: int
    running: int
    completed: int
    failed: int
    dead_letter: int
    last_completed_at: datetime | None
    terminal_24h: int
    completed_24h: int
    success_rate_24h: float | None


@router.get("/verification-jobs")
async def list_jobs(
    caller: AdminCaller,
    supabase: SupabaseClient,
    status: Status | None = None,
    report_id: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
) -> JobPage:
    filters = {}
    if status:
        filters["status"] = f"eq.{status}"
    if report_id:
        filters["report_id"] = f"eq.{report_id}"
    rows = await Reports(supabase, caller.token, caller.identity.id).rows(
        JOBS,
        select=FIELDS,
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
        **filters,
    )
    return JobPage(data=rows)


@router.get("/verification-jobs/{job_id}")
async def get_job(job_id: UUID, caller: AdminCaller, supabase: SupabaseClient) -> Job:
    rows = await Reports(supabase, caller.token, caller.identity.id).rows(
        JOBS,
        select=FIELDS,
        id=f"eq.{job_id}",
        limit=1,
    )
    if not rows:
        raise HTTPException(404, "Verification job not found.")
    return Job.model_validate(rows[0])


@router.post("/verification-jobs/enqueue-batch", status_code=202)
async def enqueue(
    body: Batch, caller: AdminCaller, supabase: SupabaseClient
) -> BatchResult:
    response = await supabase.request(
        "POST",
        "/rest/v1/rpc/verification_batch_evidence",
        caller.token,
        json={"p_limit": body.limit, "p_offset": body.offset},
    )
    if not response.is_success:
        raise unavailable()
    rows = decode_rows(response)
    try:
        metadata, catalog = load_assets()
    except (ValueError, OSError):
        raise unavailable() from None
    jobs = []
    for row in rows:
        try:
            snapshot = EvidenceSnapshot.model_validate(row)
            assessment = compare(snapshot, metadata.ontology_version, catalog)
        except ValueError:
            continue
        jobs.append(
            {
                "report_id": str(snapshot.report_id),
                "fingerprint": assessment.input_fingerprint,
            }
        )
    saved = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/enqueue_verification_jobs",
        json={
            "p_admin": str(caller.identity.id),
            "p_jobs": jobs,
        },
    )
    if saved.status_code == 429:
        raise HTTPException(429, "Wait five seconds before enqueuing another batch.")
    if not saved.is_success:
        raise unavailable()
    added = saved.json()
    return BatchResult(
        eligible_count=len(jobs), enqueued_count=added, skipped_count=len(rows) - added
    )


@router.get("/verification-worker/status")
async def worker_status(caller: AdminCaller, supabase: SupabaseClient) -> Summary:
    response = await supabase.request(
        "POST", "/rest/v1/rpc/verification_job_summary", caller.token, json={}
    )
    if not response.is_success:
        raise unavailable()
    counts = response.json()
    ops = await operations(caller, supabase, 24)
    settings = supabase.settings
    age = ops.heartbeat_age_seconds
    return_summary = {
        "configured_enabled": settings.verification_worker_enabled,
        "execution_mode": settings.verification_execution_mode,
        "health": health_state(
            settings.verification_worker_enabled,
            age,
            settings.verification_stale_seconds,
            settings.verification_offline_seconds,
        ),
        "last_heartbeat_at": ops.last_heartbeat_at,
        "heartbeat_age_seconds": age,
        "active_workers": ops.active_workers,
    }
    terminal = counts["terminal_24h"]
    return Summary(
        **counts,
        **return_summary,
        enqueue_configured=bool(
            supabase.settings.supabase_worker_key.get_secret_value()
        ),
        success_rate_24h=round(100 * counts["completed_24h"] / terminal, 1)
        if terminal
        else None,
    )



@router.post("/verification-worker/run")
async def run_next_job(caller: AdminCaller, supabase: SupabaseClient):
    # AdminCaller verifies both identity and the database administrator role.
    settings = supabase.settings
    if not settings.verification_worker_enabled:
        raise HTTPException(409, "Verification processing is disabled.")
    if settings.verification_execution_mode != "on_demand":
        raise HTTPException(409, "This deployment uses a continuous worker.")
    dsn = settings.verification_worker_dsn.get_secret_value()
    if not dsn:
        raise unavailable()
    import psycopg

    from app.workers.verification_worker import run_once

    try:
        return await run_once(dsn, settings)
    except (psycopg.Error, TimeoutError):
        # Never return connection strings or database error details to the client.
        raise unavailable() from None


def health_state(enabled, age, stale, offline):
    if not enabled:
        return "disabled"
    if age is None or age >= offline:
        return "offline"
    return "stale" if age >= stale else "online"


class Operations(BaseModel):
    queued: int
    ready: int
    running: int
    stale_leases: int
    completed: int
    failed: int
    dead_letter: int
    average_duration_seconds: float | None
    last_heartbeat_at: datetime | None
    heartbeat_age_seconds: float | None
    active_workers: int


class Metrics(Operations):
    window_hours: int
    terminal_success_rate: float | None


async def operations(caller, supabase, hours):
    response = await supabase.request(
        "POST",
        "/rest/v1/rpc/verification_operations",
        caller.token,
        json={
            "p_hours": hours,
            "p_offline": supabase.settings.verification_offline_seconds,
        },
    )
    if not response.is_success:
        raise unavailable()
    return Operations.model_validate(response.json())


@router.get("/verification-worker/metrics")
async def worker_metrics(
    caller: AdminCaller,
    supabase: SupabaseClient,
    window_hours: Annotated[int, Query(ge=1, le=168)] = 24,
) -> Metrics:
    ops = await operations(caller, supabase, window_hours)
    terminal = ops.completed + ops.dead_letter
    return Metrics(
        **ops.model_dump(),
        window_hours=window_hours,
        terminal_success_rate=round(100 * ops.completed / terminal, 1)
        if terminal
        else None,
    )


class EventDetails(BaseModel):
    attempt: int | None = None
    status: Status | None = None
    error_code: str | None = None
    reason: str | None = None
    retry_of_job_id: UUID | None = None
    replacement_id: UUID | None = None
    reused: bool | None = None


class Event(BaseModel):
    id: UUID
    action: str
    actor_id: UUID | None
    created_at: datetime
    details: EventDetails


class EventPage(BaseModel):
    data: list[Event]


@router.get("/verification-jobs/{job_id}/events")
async def job_events(
    job_id: UUID,
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
) -> EventPage:
    await get_job(job_id, caller, supabase)
    rows = await Reports(supabase, caller.token, caller.identity.id).rows(
        "/rest/v1/audit_logs",
        select="id,action,actor_id,created_at,details",
        entity_type="eq.verification_jobs",
        entity_id=f"eq.{job_id}",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )
    return EventPage(data=rows)


class RetryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
    ]


class RetryResult(BaseModel):
    original_job_id: UUID
    new_job_id: UUID
    status: Literal["queued", "completed"]
    dry_run: Literal[True]


@router.post("/verification-jobs/{job_id}/retry", status_code=202)
async def retry_job(
    job_id: UUID,
    body: RetryRequest,
    caller: AdminCaller,
    supabase: SupabaseClient,
) -> RetryResult:
    job = await get_job(job_id, caller, supabase)
    if job.status != "dead_letter" or job.retry_of_job_id:
        raise HTTPException(409, "This job is not eligible for recovery.")
    _, assessment = await current(job.report_id, caller, supabase)
    response = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/retry_verification_job",
        json={
            "p_job": str(job_id),
            "p_admin": str(caller.identity.id),
            "p_fingerprint": assessment.input_fingerprint,
            "p_reason": body.reason,
        },
    )
    messages = {
        403: "Administrator access required.",
        404: "Verification job not found.",
        409: "This job is not eligible for recovery or an equivalent job is already queued.",
        422: "Enter a brief recovery reason without URLs or credentials.",
        429: "Wait five seconds before requesting another recovery.",
    }
    if response.status_code in messages:
        raise HTTPException(response.status_code, messages[response.status_code])
    if not response.is_success:
        raise unavailable()
    return RetryResult.model_validate(response.json())
