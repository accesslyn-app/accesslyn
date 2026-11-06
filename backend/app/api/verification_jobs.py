from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.api.routes import AdminCaller, SupabaseClient
from app.api.verification import unavailable
from app.db.reports import Reports, decode_rows
from app.ontology.engine import load_assets
from app.verification.assessment import EvidenceSnapshot, compare

router = APIRouter(prefix="/api/v1/admin", tags=["verification automation"])
JOBS = "/rest/v1/verification_jobs"
FIELDS = "id,report_id,status,attempt_count,available_at,worker_id,assessment_id,error_code,created_at,started_at,completed_at"
Status = Literal["queued", "running", "completed", "failed", "dead_letter"]


class Job(BaseModel):
    id: UUID
    report_id: UUID
    status: Status
    attempt_count: int
    max_attempts: int = 3
    available_at: datetime
    worker_id: UUID | None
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
    terminal = counts["terminal_24h"]
    return Summary(
        **counts,
        enqueue_configured=bool(
            supabase.settings.supabase_worker_key.get_secret_value()
        ),
        success_rate_24h=round(100 * counts["completed_24h"] / terminal, 1)
        if terminal
        else None,
    )
