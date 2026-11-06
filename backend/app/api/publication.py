from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.api.reports import HistoryQuery
from app.api.routes import AdminCaller, SupabaseClient
from app.db.reports import Reports, status_check, unavailable
from app.schemas.facility import Measurement

router = APIRouter(prefix="/api/v1/admin", tags=["publication"])
Reason = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
]
Version = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{32}$")]


class Values(BaseModel):
    is_available: bool | None
    measurements: dict[Measurement, float]


class Candidate(BaseModel):
    report_id: UUID
    facility_id: UUID
    facility_name: str
    feature_type: str
    publication_status: Literal["unpublished"]
    verified_at: datetime | None


class CandidatePage(BaseModel):
    data: list[Candidate]
    count: int
    total: int
    limit: int
    offset: int


class Preview(BaseModel):
    report_id: UUID
    facility_id: UUID
    facility_name: str
    feature_type: str
    current: Values
    proposed: Values
    has_feature: bool
    version: Version
    publication_status: Literal["unpublished", "published", "dismissed"]


class Dismiss(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: Reason


class Publish(Dismiss):
    expected_version: Version
    include_availability: bool
    measurement_keys: list[Measurement] = Field(max_length=5)


class Outcome(BaseModel):
    report_id: UUID
    publication_status: Literal["published", "dismissed"]
    performed_at: datetime


class HistoryItem(BaseModel):
    report_id: UUID
    facility_id: UUID
    facility_name: str
    feature_id: UUID | None
    feature_type: str
    action: Literal["feature_published", "publication_dismissed"]
    performed_by: UUID | None
    performed_at: datetime
    reason: str
    previous_values: Values
    published_values: Values | None
    selected_fields: list[str] | None
    source_version: Version


class HistoryPage(BaseModel):
    data: list[HistoryItem]
    count: int
    limit: int
    offset: int


async def rpc(
    supabase: SupabaseClient, caller: AdminCaller, name: str, *, params=None, body=None
):
    result = await supabase.request(
        "GET" if body is None else "POST",
        f"/rest/v1/rpc/{name}",
        caller.token,
        params=params,
        json=body,
    )
    if result.status_code == 403:
        raise HTTPException(403, "Administrator access required.")
    if result.status_code == 404 and name == "accessibility_publication":
        # Distinguish the RPC's explicit missing-report result from an unapplied migration.
        if result.json().get("code") == "PT404":
            raise HTTPException(404, "Report not found.")
        raise unavailable()
    if result.status_code == 409:
        raise HTTPException(
            409, "Publication is no longer eligible or the preview has changed."
        )
    if result.status_code == 400:
        raise HTTPException(422, "The selected publication fields are invalid.")
    try:
        return status_check(result).json()
    except ValueError:
        raise unavailable() from None


@router.get("/publication-candidates")
async def candidates(
    query: Annotated[HistoryQuery, Query()],
    caller: AdminCaller,
    supabase: SupabaseClient,
) -> CandidatePage:
    return await rpc(
        supabase,
        caller,
        "publication_candidates",
        params={"p_limit": query.limit, "p_offset": query.offset},
    )


@router.get("/reports/{report_id}/publication-preview")
async def preview(
    report_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> Preview:
    return await rpc(
        supabase,
        caller,
        "accessibility_publication",
        body={"p_report_id": str(report_id)},
    )


@router.post("/reports/{report_id}/publish")
async def publish(
    report_id: UUID, data: Publish, caller: AdminCaller, supabase: SupabaseClient
) -> Outcome:
    return await rpc(
        supabase,
        caller,
        "accessibility_publication",
        body={
            "p_report_id": str(report_id),
            "p_action": "publish",
            "p_version": data.expected_version,
            "p_reason": data.reason,
            "p_availability": data.include_availability,
            "p_measurements": data.measurement_keys,
        },
    )


@router.post("/reports/{report_id}/dismiss-publication")
async def dismiss(
    report_id: UUID, data: Dismiss, caller: AdminCaller, supabase: SupabaseClient
) -> Outcome:
    return await rpc(
        supabase,
        caller,
        "accessibility_publication",
        body={
            "p_report_id": str(report_id),
            "p_action": "dismiss",
            "p_reason": data.reason,
        },
    )


@router.get("/publications")
async def history(
    query: Annotated[HistoryQuery, Query()],
    caller: AdminCaller,
    supabase: SupabaseClient,
) -> HistoryPage:
    rows = await Reports(supabase, caller.token, caller.identity.id).rows(
        "/rest/v1/audit_logs",
        select="actor_id,action,entity_id,created_at,details",
        entity_type="eq.accessibility_reports",
        action="in.(feature_published,publication_dismissed)",
        order="created_at.desc,id.desc",
        limit=query.limit,
        offset=query.offset,
    )
    return HistoryPage(
        data=[
            HistoryItem.model_validate(
                {
                    **row["details"],
                    "report_id": row["entity_id"],
                    "action": row["action"],
                    "performed_by": row["actor_id"],
                    "performed_at": row["created_at"],
                }
            )
            for row in rows
        ],
        count=len(rows),
        limit=query.limit,
        offset=query.offset,
    )
