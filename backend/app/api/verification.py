from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, ValidationError

from app.api.routes import AdminCaller, SupabaseClient
from app.db.reports import Reports
from app.ontology.engine import load_assets
from app.verification.assessment import Assessment, EvidenceSnapshot, Outcome, compare

router = APIRouter(prefix="/api/v1/admin", tags=["verification assessments"])
TABLE = "/rest/v1/verification_assessments"
FIELDS = "id,created_at,input_snapshot,result"


class AssessmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reuse_if_unchanged: bool = True


class SavedAssessment(BaseModel):
    id: UUID
    reused: bool


class AssessmentReceipt(BaseModel):
    assessment_id: UUID
    status: Literal["completed"] = "completed"
    outcome: Outcome
    reused: bool


class AssessmentRecord(BaseModel):
    id: UUID
    created_at: datetime
    input_snapshot: EvidenceSnapshot
    result: Assessment


class AssessmentDetail(AssessmentRecord):
    stale: bool


class HistoryItem(BaseModel):
    id: UUID
    created_at: datetime
    outcome: Outcome
    stale: bool


class AssessmentHistory(BaseModel):
    can_run: bool
    data: list[HistoryItem]


def unavailable():
    return HTTPException(503, "Verification assessment is temporarily unavailable.")


async def current(report_id: UUID, caller: AdminCaller, supabase: SupabaseClient):
    response = await supabase.request(
        "POST",
        "/rest/v1/rpc/verification_evidence",
        caller.token,
        json={"p_report": str(report_id)},
    )
    if response.status_code == 404:
        raise HTTPException(404, "Report not found.")
    if response.status_code == 403:
        raise HTTPException(403, "Administrator access required.")
    if not response.is_success:
        raise unavailable()
    try:
        snapshot = EvidenceSnapshot.model_validate(response.json())
        if snapshot.report_id != report_id:
            raise ValueError("Unexpected report")
        metadata, catalog = load_assets()
        return snapshot, compare(snapshot, metadata.ontology_version, catalog)
    except (ValueError, OSError):
        raise unavailable() from None


@router.post("/reports/{report_id}/verification-assessments", status_code=201)
async def run_assessment(
    report_id: UUID,
    body: AssessmentRequest,
    response: Response,
    caller: AdminCaller,
    supabase: SupabaseClient,
) -> AssessmentReceipt:
    snapshot, result = await current(report_id, caller, supabase)
    saved = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/save_verification_assessment",
        json={
            "p_report": str(report_id),
            "p_admin": str(caller.identity.id),
            "p_snapshot": snapshot.model_dump(mode="json"),
            "p_result": result.model_dump(mode="json"),
            "p_reuse": body.reuse_if_unchanged,
        },
    )
    if saved.status_code == 404:
        raise HTTPException(404, "Report not found.")
    if saved.status_code == 403:
        raise HTTPException(403, "Administrator access required.")
    if not saved.is_success:
        raise unavailable()
    try:
        receipt = SavedAssessment.model_validate(saved.json())
    except ValueError:
        raise unavailable() from None
    if receipt.reused:
        response.status_code = 200
    return AssessmentReceipt(
        assessment_id=receipt.id, outcome=result.outcome, reused=receipt.reused
    )


@router.get("/reports/{report_id}/verification-assessments")
async def assessment_history(
    report_id: UUID,
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
) -> AssessmentHistory:
    _, result = await current(report_id, caller, supabase)
    rows = await Reports(supabase, caller.token, caller.identity.id).rows(
        TABLE,
        select="id,created_at,outcome:result->>outcome,input_fingerprint",
        report_id=f"eq.{report_id}",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )
    try:
        return AssessmentHistory(
            can_run=bool(supabase.settings.supabase_worker_key.get_secret_value()),
            data=[
                HistoryItem(
                    **row,
                    stale=row["input_fingerprint"] != result.input_fingerprint,
                )
                for row in rows
            ],
        )
    except (ValidationError, KeyError):
        raise unavailable() from None


@router.get("/verification-assessments/{assessment_id}")
async def assessment_detail(
    assessment_id: UUID,
    caller: AdminCaller,
    supabase: SupabaseClient,
) -> AssessmentDetail:
    rows = await Reports(supabase, caller.token, caller.identity.id).rows(
        TABLE,
        select=FIELDS,
        id=f"eq.{assessment_id}",
        limit=1,
    )
    if not rows:
        raise HTTPException(404, "Assessment not found.")
    try:
        record = AssessmentRecord.model_validate(rows[0])
    except ValidationError:
        raise unavailable() from None
    _, result = await current(record.input_snapshot.report_id, caller, supabase)
    return AssessmentDetail(
        **record.model_dump(),
        stale=record.result.input_fingerprint != result.input_fingerprint,
    )
