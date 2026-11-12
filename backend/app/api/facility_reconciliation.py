from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.api.facility_management import FIELDS, Name
from app.api.facility_quality import Offset, PageSize, Reason, source
from app.api.readiness import throttle
from app.api.routes import AdminCaller, SupabaseClient
from app.api.scoring_reviews import rows
from app.facilities.quality import evaluate
from app.schemas.facility import Category

router = APIRouter(
    prefix="/api/v1/admin/facility-reconciliation", tags=["facility reconciliation"]
)
CASES = "facility_reconciliation_cases"
PROPOSALS = "facility_correction_proposals"
EVIDENCE = "facility_reconciliation_evidence"
DECISIONS = "facility_reconciliation_decisions"
EVENTS = "facility_reconciliation_events"
Priority = Literal["P0", "P1", "P2", "P3"]
Status = Literal[
    "open",
    "investigating",
    "proposed",
    "needs_revision",
    "approved",
    "applied",
    "verified",
    "closed_distinct",
    "rejected",
]


class Versioned(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: int = Field(strict=True, ge=1, le=2147483647)


class CreateCase(Versioned):
    finding_id: UUID
    priority: Priority


class Assignment(Versioned):
    assigned_to: UUID


class Evidence(Versioned):
    evidence_type: Literal[
        "facility_observation",
        "verified_reference",
        "manual_inspection",
        "test_result",
        "documentation",
    ]
    reference: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,199}$")
    description: Reason


class Changes(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    name: Name | None = None
    address: (
        Annotated[
            str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
        ]
        | None
    ) = None
    description: (
        Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] | None
    ) = None
    category: Category | None = None
    latitude: float | None = Field(None, ge=-90, le=90, strict=True)
    longitude: float | None = Field(None, ge=-180, le=180, strict=True)

    @model_validator(mode="after")
    def validate_changes(self):
        if not self.model_fields_set or any(
            getattr(self, key) is None
            for key in self.model_fields_set - {"description"}
        ):
            raise ValueError("Provide at least one valid correction")
        if self.description == "":
            self.description = None
        return self


class Reasoned(Versioned):
    reason: Reason


class Proposal(Reasoned):
    changes: Changes


class Decision(Reasoned):
    decision: Literal["approved", "rejected", "needs_revision"]


class Application(Versioned):
    confirmed: Literal[True]
    confirmed_public_change: bool = Field(False, strict=True)


async def action(kind, item_id, payload, caller, supabase):
    throttle(caller.identity.id, "write")
    response = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/facility_reconciliation_action",
        json={
            "p_actor": str(caller.identity.id),
            "p_action": kind,
            "p_id": str(item_id),
            "p_payload": payload,
        },
    )
    code = response.status_code
    if response.is_success:
        result = response.json()
        if "error" not in result:
            return result
        code = result["error"]
    raise HTTPException(
        code if code in {403, 404, 409, 422} else 422 if code == 400 else 503,
        {
            403: "This action requires an authorized independent administrator.",
            404: "Reconciliation record not found.",
            409: "Case, finding, or facility changed. Refresh before continuing.",
            400: "Check the correction, supporting evidence, and required fields.",
            422: "Check the correction and confirm any public directory change.",
        }.get(code, "Reconciliation is temporarily unavailable."),
    )


async def one(table, item_id, caller, supabase, select="*"):
    found = await rows(
        table, caller, supabase, id=f"eq.{item_id}", select=select, limit=1
    )
    if not found:
        raise HTTPException(404, "Reconciliation record not found.")
    return found[0]


async def case_rows(table, case_id, caller, supabase, limit=20, offset=0):
    return await rows(
        table,
        caller,
        supabase,
        case_id=f"eq.{case_id}",
        select="*",
        order="created_at.desc,id.desc",
        limit=limit,
        offset=offset,
    )


@router.get("/cases")
async def cases(
    caller: AdminCaller,
    supabase: SupabaseClient,
    status: Status | None = None,
    priority: Priority | None = None,
    assigned_to: UUID | None = None,
    facility_id: UUID | None = None,
    source_finding_id: UUID | None = None,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    throttle(caller.identity.id, "read")
    filters = {
        key: f"eq.{value}"
        for key, value in {
            "status": status,
            "priority": priority,
            "assigned_to": assigned_to,
            "facility_id": facility_id,
            "source_finding_id": source_finding_id,
        }.items()
        if value is not None
    }
    return {
        "data": await rows(
            CASES,
            caller,
            supabase,
            select="*",
            order="updated_at.desc,id.desc",
            limit=limit,
            offset=offset,
            **filters,
        )
    }


@router.post("/cases", status_code=201)
async def create(body: CreateCase, caller: AdminCaller, supabase: SupabaseClient):
    return await action(
        "create", body.finding_id, body.model_dump(mode="json"), caller, supabase
    )


@router.get("/cases/{case_id}")
async def detail(case_id: UUID, caller: AdminCaller, supabase: SupabaseClient):
    throttle(caller.identity.id, "read")
    case = await one(CASES, case_id, caller, supabase)
    finding = await one(
        "facility_quality_findings", case["source_finding_id"], caller, supabase
    )
    facility = await one("facilities", case["facility_id"], caller, supabase, FIELDS)
    candidate = (
        await one("facilities", case["candidate_facility_id"], caller, supabase, FIELDS)
        if case["candidate_facility_id"]
        else None
    )
    proposals = await case_rows(PROPOSALS, case_id, caller, supabase)
    evidence = await case_rows(EVIDENCE, case_id, caller, supabase)
    return {
        "case": case,
        "finding": finding,
        "facility": facility,
        "candidate": candidate,
        "proposals": proposals,
        "evidence": evidence,
    }


@router.patch("/cases/{case_id}/assignment")
async def assign(
    case_id: UUID, body: Assignment, caller: AdminCaller, supabase: SupabaseClient
):
    return await action(
        "assignment", case_id, body.model_dump(mode="json"), caller, supabase
    )


@router.post("/cases/{case_id}/evidence")
async def add_evidence(
    case_id: UUID, body: Evidence, caller: AdminCaller, supabase: SupabaseClient
):
    return await action(
        "evidence", case_id, body.model_dump(mode="json"), caller, supabase
    )


@router.post("/cases/{case_id}/proposals")
async def propose(
    case_id: UUID, body: Proposal, caller: AdminCaller, supabase: SupabaseClient
):
    return await action(
        "propose",
        case_id,
        body.model_dump(mode="json", exclude_unset=True),
        caller,
        supabase,
    )


@router.get("/proposals/{proposal_id}")
async def proposal_detail(
    proposal_id: UUID, caller: AdminCaller, supabase: SupabaseClient
):
    throttle(caller.identity.id, "read")
    proposal = await one(PROPOSALS, proposal_id, caller, supabase)
    case = await one(CASES, proposal["case_id"], caller, supabase)
    decisions = await rows(
        DECISIONS,
        caller,
        supabase,
        proposal_id=f"eq.{proposal_id}",
        select="*",
        limit=1,
    )
    return {
        "proposal": proposal,
        "case": case,
        "decision": decisions[0] if decisions else None,
    }


@router.post("/proposals/{proposal_id}/decision")
async def decide(
    proposal_id: UUID, body: Decision, caller: AdminCaller, supabase: SupabaseClient
):
    return await action(
        "decision", proposal_id, body.model_dump(mode="json"), caller, supabase
    )


@router.post("/proposals/{proposal_id}/apply")
async def apply(
    proposal_id: UUID, body: Application, caller: AdminCaller, supabase: SupabaseClient
):
    return await action(
        "apply", proposal_id, body.model_dump(mode="json"), caller, supabase
    )


@router.post("/cases/{case_id}/verify")
async def verify(
    case_id: UUID, body: Reasoned, caller: AdminCaller, supabase: SupabaseClient
):
    evaluation = evaluate(await source(caller, supabase)) | {"request_id": str(uuid4())}
    return await action(
        "verify",
        case_id,
        body.model_dump(mode="json") | {"evaluation": evaluation},
        caller,
        supabase,
    )


@router.post("/cases/{case_id}/close-distinct")
async def close_distinct(
    case_id: UUID, body: Reasoned, caller: AdminCaller, supabase: SupabaseClient
):
    return await action(
        "close-distinct", case_id, body.model_dump(mode="json"), caller, supabase
    )


@router.get("/cases/{case_id}/events")
async def events(
    case_id: UUID,
    caller: AdminCaller,
    supabase: SupabaseClient,
    limit: PageSize = 20,
    offset: Offset = 0,
):
    throttle(caller.identity.id, "read")
    await one(CASES, case_id, caller, supabase, "id")
    return {"data": await case_rows(EVENTS, case_id, caller, supabase, limit, offset)}


@router.get("/metrics")
async def metrics(caller: AdminCaller, supabase: SupabaseClient):
    throttle(caller.identity.id, "read")
    response = await supabase.request(
        "POST", "/rest/v1/rpc/facility_reconciliation_metrics", caller.token, json={}
    )
    if not response.is_success:
        raise HTTPException(503, "Reconciliation metrics unavailable.")
    return response.json()
