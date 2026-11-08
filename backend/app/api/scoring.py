from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field

from app.api.routes import AdminCaller, SupabaseClient
from app.db.reports import Reports
from app.ontology.engine import load_assets
from app.scoring.engine import ScoreEvidence, ScoreResult, calculate, load_model
from app.scoring.explanations import ScoreExplanation, explain

router = APIRouter(prefix="/api/v1/admin", tags=["internal demonstration scoring"])
TABLE = "/rest/v1/accessibility_score_snapshots"


class SourceEnvelope(BaseModel):
    evidence: ScoreEvidence
    source_version: str


class ScorePreview(ScoreResult):
    can_save: bool
    explanation: ScoreExplanation


class SaveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scoring_model_version: str
    expected_input_fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")


class SavedScore(BaseModel):
    score_id: UUID
    reused: bool


class ScoreRecord(BaseModel):
    id: UUID
    facility_id: UUID
    calculated_at: datetime
    input_snapshot: ScoreEvidence
    result: ScoreResult


class ScoreDetail(ScoreRecord):
    stale: bool
    explanation: ScoreExplanation


class HistoryItem(BaseModel):
    id: UUID
    calculated_at: datetime
    result: ScoreResult
    stale: bool


class ScoreHistory(BaseModel):
    data: list[HistoryItem]


def unavailable():
    return HTTPException(503, "Internal scoring is temporarily unavailable.")


def require_enabled(supabase):
    if not supabase.settings.accessibility_scoring_enabled:
        raise HTTPException(503, "Internal scoring is disabled.")


async def current(facility_id, caller, supabase):
    response = await supabase.request(
        "POST",
        "/rest/v1/rpc/scoring_evidence",
        caller.token,
        json={"p_facility": str(facility_id)},
    )
    if response.status_code == 404:
        raise HTTPException(404, "Published facility not found.")
    if response.status_code == 403:
        raise HTTPException(403, "Administrator access required.")
    if not response.is_success:
        raise unavailable()
    try:
        source = SourceEnvelope.model_validate(response.json())
        if source.evidence.facility_id != facility_id:
            raise ValueError("Unexpected facility")
        metadata, catalog = load_assets()
        result = calculate(
            source.evidence, load_model(), metadata.ontology_version, catalog
        )
        return source, result
    except (ValueError, OSError):
        raise unavailable() from None


@router.get("/facilities/{facility_id}/accessibility-score/preview")
async def preview(
    facility_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> ScorePreview:
    require_enabled(supabase)
    source, result = await current(facility_id, caller, supabase)
    return ScorePreview(
        **result.model_dump(),
        explanation=explain(result, source.evidence),
        can_save=bool(supabase.settings.supabase_worker_key.get_secret_value()),
    )


@router.post("/facilities/{facility_id}/accessibility-scores", status_code=201)
async def save(
    facility_id: UUID,
    body: SaveRequest,
    response: Response,
    caller: AdminCaller,
    supabase: SupabaseClient,
) -> SavedScore:
    require_enabled(supabase)
    try:
        model = load_model()
    except (ValueError, OSError):
        raise unavailable() from None
    if body.scoring_model_version != model.version:
        raise HTTPException(422, "Select the current scoring model.")
    source, result = await current(facility_id, caller, supabase)
    if body.expected_input_fingerprint != result.input_fingerprint:
        raise HTTPException(409, "Published evidence changed. Refresh the preview.")
    saved = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/save_accessibility_score",
        json={
            "p_facility": str(facility_id),
            "p_admin": str(caller.identity.id),
            "p_source_version": source.source_version,
            "p_result": result.model_dump(mode="json"),
        },
    )
    errors = {
        403: "Administrator access required.",
        404: "Published facility not found.",
        409: "Published evidence changed. Refresh the preview.",
        429: "Wait five seconds before saving another facility score.",
    }
    if saved.status_code in errors:
        raise HTTPException(saved.status_code, errors[saved.status_code])
    if not saved.is_success:
        raise unavailable()
    try:
        receipt = SavedScore.model_validate(saved.json())
    except ValueError:
        raise unavailable() from None
    if receipt.reused:
        response.status_code = 200
    return receipt


@router.get("/facilities/{facility_id}/accessibility-scores")
async def history(
    facility_id: UUID,
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
) -> ScoreHistory:
    _, latest = await current(facility_id, caller, supabase)
    rows = await Reports(supabase, caller.token, caller.identity.id).rows(
        TABLE,
        select="id,calculated_at,result",
        facility_id=f"eq.{facility_id}",
        order="calculated_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )
    try:
        return ScoreHistory(
            data=[
                HistoryItem(
                    **row,
                    stale=row["result"]["input_fingerprint"]
                    != latest.input_fingerprint,
                )
                for row in rows
            ]
        )
    except (ValueError, KeyError):
        raise unavailable() from None


@router.get("/accessibility-scores/{score_id}")
async def detail(
    score_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> ScoreDetail:
    rows = await Reports(supabase, caller.token, caller.identity.id).rows(
        TABLE,
        select="id,facility_id,calculated_at,input_snapshot,result",
        id=f"eq.{score_id}",
        limit=1,
    )
    if not rows:
        raise HTTPException(404, "Score snapshot not found.")
    try:
        record = ScoreRecord.model_validate(rows[0])
    except ValueError:
        raise unavailable() from None
    _, latest = await current(record.facility_id, caller, supabase)
    return ScoreDetail(
        **record.model_dump(),
        explanation=explain(record.result, record.input_snapshot),
        stale=record.result.input_fingerprint != latest.input_fingerprint,
    )
