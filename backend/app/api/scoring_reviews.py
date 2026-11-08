from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.api.routes import AdminCaller, SupabaseClient
from app.api.scoring import detail as score_detail
from app.db.reports import Reports
from app.scoring.reviews import Candidate, select_sample

router = APIRouter(
    prefix="/api/v1/admin/scoring-reviews", tags=["scoring quality review"]
)
ROOT = "/rest/v1/"
NonBlank = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
Issue = Literal[
    "FORMULA_MISMATCH",
    "COVERAGE_MISMATCH",
    "MISSING_EXPLANATION",
    "MISLEADING_EXPLANATION",
    "INCORRECT_APPLICABILITY",
    "STALE_SNAPSHOT",
    "PROVENANCE_MISSING",
    "UNSUPPORTED_RULE_HANDLING",
    "INVALID_INPUT_HANDLING",
    "UI_DISPLAY_MISMATCH",
    "OTHER",
]


class BatchInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: NonBlank
    protocol_version: Literal["review-1.0.0"] = "review-1.0.0"
    scoring_model_version: Literal["demo-1.0.0"] = "demo-1.0.0"
    selection_seed: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
    ]
    target_sample_size: int = Field(12, ge=1, le=20)
    previous_batch_id: UUID | None = None


class Assignment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reviewer_id: UUID


class Feedback(BaseModel):
    model_config = ConfigDict(extra="forbid")
    correctness: Literal["correct", "incorrect", "uncertain"]
    explanation_quality: Literal["clear", "needs_improvement", "unclear"]
    coverage_assessment: Literal["appropriate", "inappropriate", "uncertain"]
    issue_codes: list[Issue] = Field(default_factory=list, max_length=11)
    comment: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=2000)
    ] = ""
    expected_revision: int = Field(ge=0, le=10000)

    @model_validator(mode="after")
    def validate_comment(self):
        if (
            "OTHER" in self.issue_codes or self.correctness == "incorrect"
        ) and not self.comment:
            raise ValueError("A comment is required for OTHER or incorrect judgments.")
        if len(set(self.issue_codes)) != len(self.issue_codes):
            raise ValueError("Duplicate issue codes.")
        return self


class Batch(BaseModel):
    id: UUID
    title: str
    protocol_version: str
    scoring_model_version: str
    selection_seed: str
    selection_manifest: dict
    status: Literal["draft", "in_review", "finalized", "cancelled"]
    created_by: UUID
    created_at: datetime
    finalized_at: datetime | None


class Item(BaseModel):
    id: UUID
    batch_id: UUID
    score_snapshot_id: UUID
    stratum_codes: list[str]
    source_kind: Literal["synthetic", "authorized_facility"]
    assigned_reviewer_id: UUID | None


async def rows(table, caller, supabase, **filters):
    return await Reports(supabase, caller.token, caller.identity.id).rows(
        ROOT + table, **filters
    )


async def get_batch(batch_id, caller, supabase):
    data = await rows(
        "scoring_review_batches",
        caller,
        supabase,
        id=f"eq.{batch_id}",
        select="*",
        limit=1,
    )
    if not data:
        raise HTTPException(404, "Review batch not found.")
    return Batch.model_validate(data[0])


async def action(kind, caller, supabase, batch=None, item=None, payload=None):
    response = await supabase.worker_request(
        "POST",
        ROOT + "rpc/scoring_review_action",
        json={
            "p_actor": str(caller.identity.id),
            "p_action": kind,
            "p_batch": str(batch) if batch else None,
            "p_item": str(item) if item else None,
            "p_payload": payload or {},
        },
    )
    errors = {
        403: "Review permission denied.",
        404: "Review or score snapshot not found.",
        409: "Review state or feedback revision changed, or required reviews are incomplete.",
        429: "Wait briefly before submitting another review action.",
        400: "Invalid review data.",
    }
    if response.status_code in errors:
        raise HTTPException(
            422 if response.status_code == 400 else response.status_code,
            errors[response.status_code],
        )
    if not response.is_success:
        raise HTTPException(503, "Review service temporarily unavailable.")
    return response.json()


@router.post("/batches", status_code=201)
async def create(
    body: BatchInput, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    response = await supabase.request(
        "POST", ROOT + "rpc/scoring_review_candidates", caller.token, json={}
    )
    if not response.is_success:
        raise HTTPException(503, "Review sampling temporarily unavailable.")
    try:
        population = [Candidate.model_validate(row) for row in response.json()]
        manifest, items = select_sample(
            population, body.selection_seed, body.target_sample_size
        )
    except (ValueError, TypeError):
        raise HTTPException(503, "Review sampling temporarily unavailable.") from None
    if body.previous_batch_id:
        previous = await get_batch(body.previous_batch_id, caller, supabase)
        if previous.status not in ("finalized", "cancelled"):
            raise HTTPException(409, "The referenced earlier batch must be closed.")
        manifest["previous_batch_id"] = str(body.previous_batch_id)
    if not items:
        raise HTTPException(
            409,
            "Save at least one internal scoring snapshot before creating a review batch.",
        )
    return await action(
        "create",
        caller,
        supabase,
        payload=body.model_dump(
            mode="json", exclude={"target_sample_size", "previous_batch_id"}
        )
        | {"selection_manifest": manifest, "items": items},
    )


@router.get("/batches")
async def batches(
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
) -> dict:
    data = await rows(
        "scoring_review_batches",
        caller,
        supabase,
        select="*",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )
    return {"data": [Batch.model_validate(row) for row in data]}


@router.get("/batches/{batch_id}")
async def batch(batch_id: UUID, caller: AdminCaller, supabase: SupabaseClient) -> Batch:
    return await get_batch(batch_id, caller, supabase)


@router.get("/batches/{batch_id}/items")
async def items(batch_id: UUID, caller: AdminCaller, supabase: SupabaseClient) -> dict:
    await get_batch(batch_id, caller, supabase)
    data = await rows(
        "scoring_review_items",
        caller,
        supabase,
        batch_id=f"eq.{batch_id}",
        select="*",
        order="id.asc",
        limit=20,
    )
    return {"data": [Item.model_validate(row) for row in data]}


@router.get("/items/{item_id}")
async def item(item_id: UUID, caller: AdminCaller, supabase: SupabaseClient) -> dict:
    data = await rows(
        "scoring_review_items",
        caller,
        supabase,
        id=f"eq.{item_id}",
        select="*",
        limit=1,
    )
    if not data:
        raise HTTPException(404, "Assigned review item not found.")
    record = Item.model_validate(data[0])
    b = await get_batch(record.batch_id, caller, supabase)
    history = await rows(
        "scoring_review_feedback",
        caller,
        supabase,
        review_item_id=f"eq.{item_id}",
        select="*",
        order="revision.desc",
        limit=100,
    )
    score = await score_detail(record.score_snapshot_id, caller, supabase)
    return {"item": record, "batch": b, "feedback": history, "score": score}


@router.patch("/items/{item_id}/assignment")
async def assign(
    item_id: UUID, body: Assignment, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action(
        "assign", caller, supabase, item=item_id, payload=body.model_dump(mode="json")
    )


@router.post("/items/{item_id}/feedback", status_code=201)
async def feedback(
    item_id: UUID, body: Feedback, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action(
        "feedback", caller, supabase, item=item_id, payload=body.model_dump()
    )


@router.post("/batches/{batch_id}/start")
async def start(batch_id: UUID, caller: AdminCaller, supabase: SupabaseClient) -> dict:
    return await action("start", caller, supabase, batch=batch_id)


@router.get("/batches/{batch_id}/summary")
async def summary(
    batch_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    await get_batch(batch_id, caller, supabase)
    response = await supabase.request(
        "POST",
        ROOT + "rpc/scoring_review_summary",
        caller.token,
        json={"p_batch": str(batch_id)},
    )
    if not response.is_success:
        raise HTTPException(503, "Review summary temporarily unavailable.")
    return response.json()


@router.post("/batches/{batch_id}/finalize")
async def finalize(
    batch_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action("finalize", caller, supabase, batch=batch_id)


@router.get("/batches/{batch_id}/evidence")
async def evidence(
    batch_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    await get_batch(batch_id, caller, supabase)
    data = await rows(
        "scoring_review_evidence",
        caller,
        supabase,
        batch_id=f"eq.{batch_id}",
        select="*",
        limit=1,
    )
    if not data:
        raise HTTPException(404, "Review evidence has not been finalized.")
    return data[0]


@router.post("/batches/{batch_id}/cancel")
async def cancel(batch_id: UUID, caller: AdminCaller, supabase: SupabaseClient) -> dict:
    return await action("cancel", caller, supabase, batch=batch_id)
