import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.api.routes import AdminCaller, SupabaseClient
from app.api.scoring_reviews import Issue, rows
from app.scoring.engine import ScoreEvidence, ScoreResult
from app.scoring.explanations import explain

router = APIRouter(prefix="/api/v1/admin/remediations", tags=["controlled remediation"])
Status = Literal[
    "open",
    "assigned",
    "in_progress",
    "ready_for_validation",
    "resolved",
    "reopened",
    "dismissed",
]
Priority = Literal["p0", "p1", "p2", "p3"]
Severity = Literal["critical", "high", "medium", "low"]
Text = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
]


class Create(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source_feedback_id: UUID
    source_issue_code: Issue
    title: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
    ]
    description: Text
    severity: Severity
    priority: Priority


class Version(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: int = Field(strict=True, ge=1, le=1000000)


class Assignment(Version):
    owner_id: UUID


class PriorityChange(Version):
    priority: Priority
    reason: Text


class Evidence(Version):
    evidence_type: Literal[
        "test_result",
        "commit_reference",
        "pull_request",
        "documentation",
        "manual_verification",
    ]
    reference: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
    ]
    description: Text

    @model_validator(mode="after")
    def valid_reference(self):
        patterns = {
            "test_result": r"test:[A-Za-z0-9_./:-]{1,200}",
            "commit_reference": r"commit:[a-f0-9]{40}",
            "pull_request": r"pr:[1-9][0-9]{0,7}",
            "documentation": r"doc:docs/[A-Za-z0-9_/-]+[.]md",
            "manual_verification": r"manual:[A-Za-z0-9_-]{1,100}",
        }
        if ".." in self.reference or not re.fullmatch(
            patterns[self.evidence_type], self.reference
        ):
            raise ValueError(
                "Use a repository reference identifier, not a URL or private path."
            )
        return self


class Resolution(Version):
    evidence_ids: list[UUID] = Field(min_length=1, max_length=20)
    resolution_summary: Text

    @model_validator(mode="after")
    def distinct_evidence(self):
        if len(set(self.evidence_ids)) != len(self.evidence_ids):
            raise ValueError("Duplicate evidence IDs.")
        return self


class Validation(Version):
    resolution_version: int = Field(strict=True, ge=1)
    decision: Literal["accepted", "rejected"]
    reason: Text


class Dismiss(Version):
    reason: Text


class Case(BaseModel):
    id: UUID
    source_batch_id: UUID
    source_review_item_id: UUID
    source_feedback_id: UUID
    source_evidence_id: UUID
    source_issue_code: Issue
    title: str
    description: str
    severity: Severity
    priority: Priority
    status: Status
    owner_id: UUID | None
    created_by: UUID
    version: int
    created_at: datetime
    updated_at: datetime


async def case_record(case_id, caller, supabase):
    data = await rows(
        "remediation_cases", caller, supabase, id=f"eq.{case_id}", select="*", limit=1
    )
    if not data:
        raise HTTPException(404, "Remediation case not found.")
    return Case.model_validate(data[0])


async def action(kind, body, caller, supabase, case_id=None):
    response = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/remediation_action",
        json={
            "p_actor": str(caller.identity.id),
            "p_action": kind,
            "p_case": str(case_id) if case_id else None,
            "p_payload": body.model_dump(mode="json"),
        },
    )
    errors = {
        400: "Invalid remediation data or evidence reference.",
        403: "Assigned owner or independent validator permission required.",
        404: "Remediation source or case not found.",
        409: "Case version, source, or lifecycle state conflicts. Refresh before trying again.",
    }
    if response.status_code in errors:
        raise HTTPException(
            422 if response.status_code == 400 else response.status_code,
            errors[response.status_code],
        )
    if not response.is_success:
        raise HTTPException(503, "Remediation service temporarily unavailable.")
    return response.json()


@router.get("")
async def list_cases(
    caller: AdminCaller,
    supabase: SupabaseClient,
    status: Status | None = None,
    priority: Priority | None = None,
    severity: Severity | None = None,
    owner_id: UUID | None = None,
    source_batch_id: UUID | None = None,
    source_issue_code: Issue | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
) -> dict:
    filters = {
        key: f"eq.{value}"
        for key, value in {
            "status": status,
            "priority": priority,
            "severity": severity,
            "owner_id": owner_id,
            "source_batch_id": source_batch_id,
            "source_issue_code": source_issue_code,
        }.items()
        if value is not None
    }
    data = await rows(
        "remediation_cases",
        caller,
        supabase,
        select="*",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
        **filters,
    )
    return {"data": [Case.model_validate(row) for row in data]}


@router.post("", status_code=201)
async def create(body: Create, caller: AdminCaller, supabase: SupabaseClient) -> dict:
    return await action("create", body, caller, supabase)


@router.get("/metrics")
async def metrics(caller: AdminCaller, supabase: SupabaseClient) -> dict:
    response = await supabase.request(
        "POST", "/rest/v1/rpc/remediation_metrics", caller.token, json={}
    )
    if not response.is_success:
        raise HTTPException(503, "Remediation metrics temporarily unavailable.")
    return response.json()


@router.get("/{case_id}")
async def detail(case_id: UUID, caller: AdminCaller, supabase: SupabaseClient) -> dict:
    case = await case_record(case_id, caller, supabase)
    evidence = await rows(
        "remediation_evidence",
        caller,
        supabase,
        case_id=f"eq.{case_id}",
        select="*",
        order="created_at.desc,id.desc",
        limit=100,
    )
    attempts = await rows(
        "remediation_resolution_attempts",
        caller,
        supabase,
        case_id=f"eq.{case_id}",
        select="*",
        order="resolution_version.desc",
        limit=100,
    )
    validations = await rows(
        "remediation_validations",
        caller,
        supabase,
        case_id=f"eq.{case_id}",
        select="*",
        order="resolution_version.desc",
        limit=100,
    )
    sources = await rows(
        "scoring_review_evidence",
        caller,
        supabase,
        id=f"eq.{case.source_evidence_id}",
        select="manifest,manifest_sha256",
        limit=1,
    )
    try:
        source = next(
            item
            for item in sources[0]["manifest"]["items"]
            if item["item_id"] == str(case.source_review_item_id)
        )
        result = ScoreResult.model_validate(source["result"])
        explanation = explain(
            result, ScoreEvidence.model_validate(source["published_input"])
        )
    except (ValueError, KeyError, IndexError, StopIteration):
        raise HTTPException(
            503, "Frozen remediation source temporarily unavailable."
        ) from None
    return {
        "case": case,
        "evidence": evidence,
        "attempts": attempts,
        "validations": validations,
        "source": source,
        "source_manifest_sha256": sources[0]["manifest_sha256"],
        "source_explanation": explanation,
    }


@router.get("/{case_id}/events")
async def events(
    case_id: UUID,
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
) -> dict:
    await case_record(case_id, caller, supabase)
    data = await rows(
        "remediation_events",
        caller,
        supabase,
        case_id=f"eq.{case_id}",
        select="*",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )
    return {"data": data}


@router.patch("/{case_id}/assignment")
async def assign(
    case_id: UUID, body: Assignment, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action("assign", body, caller, supabase, case_id)


@router.patch("/{case_id}/priority")
async def priority(
    case_id: UUID, body: PriorityChange, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action("priority", body, caller, supabase, case_id)


@router.post("/{case_id}/start")
async def start(
    case_id: UUID, body: Version, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action("start", body, caller, supabase, case_id)


@router.post("/{case_id}/evidence", status_code=201)
async def add_evidence(
    case_id: UUID, body: Evidence, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action("evidence", body, caller, supabase, case_id)


@router.post("/{case_id}/submit-resolution")
async def submit(
    case_id: UUID, body: Resolution, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action("submit", body, caller, supabase, case_id)


@router.post("/{case_id}/validate")
async def validate(
    case_id: UUID, body: Validation, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action("validate", body, caller, supabase, case_id)


@router.post("/{case_id}/dismiss")
async def dismiss(
    case_id: UUID, body: Dismiss, caller: AdminCaller, supabase: SupabaseClient
) -> dict:
    return await action("dismiss", body, caller, supabase, case_id)
