from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.ai.evidence import PROMPT_VERSION, Finding, MockEvidenceProvider
from app.api.routes import AdminCaller, SupabaseClient
from app.db.ai_analysis import JOB_FIELDS, JOBS, AnalysisStore, unavailable
from app.db.reports import Reports, decode_rows

router = APIRouter(prefix="/api/v1/admin", tags=["evidence analysis"])


class AnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    image_ids: list[UUID] = Field(min_length=1, max_length=1)


class AnalysisAccepted(BaseModel):
    job_id: UUID
    report_id: UUID
    status: Literal["queued"] = "queued"


class AnalysisJob(BaseModel):
    id: UUID
    report_id: UUID
    image_id: UUID
    status: Literal["queued", "processing", "completed", "failed"]
    model_id: str
    model_version: str
    prompt_version: str
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    attempt_count: int
    findings: list[Finding]
    error_code: str | None


class AnalysisPage(BaseModel):
    enabled: bool
    data: list[AnalysisJob]


@router.post("/reports/{report_id}/ai-analysis", status_code=202)
async def request_analysis(
    report_id: UUID,
    body: AnalysisRequest,
    caller: AdminCaller,
    supabase: SupabaseClient,
) -> AnalysisAccepted:
    provider = MockEvidenceProvider()
    job_id = await AnalysisStore(supabase).enqueue(
        {
            "p_report": str(report_id),
            "p_image": str(body.image_ids[0]),
            "p_admin": str(caller.identity.id),
            "p_model": provider.model_id,
            "p_version": provider.model_version,
            "p_prompt": PROMPT_VERSION,
        }
    )
    return AnalysisAccepted(job_id=job_id, report_id=report_id)


@router.get("/ai-analysis/{job_id}")
async def analysis_status(
    job_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> AnalysisJob:
    rows = await Reports(supabase, caller.token, caller.identity.id).rows(
        JOBS,
        select=JOB_FIELDS,
        id=f"eq.{job_id}",
        limit=1,
    )
    if not rows:
        raise HTTPException(404, "Analysis not found.")
    return AnalysisJob.model_validate(rows[0])


@router.get("/reports/{report_id}/ai-analyses")
async def analysis_history(
    report_id: UUID,
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
) -> AnalysisPage:
    reports = Reports(supabase, caller.token, caller.identity.id)
    await reports.get(report_id)
    enabled = supabase.settings.ai_evidence_available
    response = await supabase.request(
        "GET",
        JOBS,
        caller.token,
        params={
            "select": JOB_FIELDS,
            "report_id": f"eq.{report_id}",
            "order": "created_at.desc,id.desc",
            "limit": limit,
            "offset": offset,
        },
    )
    if not response.is_success:
        # Before migration, disabled deployments can still review reports.
        if not enabled and response.status_code == 404:
            return AnalysisPage(enabled=False, data=[])
        raise unavailable()
    return AnalysisPage(enabled=enabled, data=decode_rows(response))
