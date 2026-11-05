from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, StringConstraints

from app.api.reports import HistoryQuery
from app.api.routes import AdminCaller, SupabaseClient
from app.db.reports import (
    FIELDS,
    IMAGES,
    TABLE,
    Reports,
    decode_rows,
    detail,
    status_check,
    summary,
    unavailable,
)
from app.schemas.report import ReportDetail, ReportImage, ReportSummary

router = APIRouter(prefix="/api/v1/admin", tags=["moderation"])


class DashboardSummary(BaseModel):
    total_reports: int
    pending_reports: int
    verified_reports: int
    rejected_reports: int
    total_facilities: int


class QueueQuery(HistoryQuery):
    status: Literal["pending", "verified", "rejected"] = "pending"
    facility_id: UUID | None = None


class QueueItem(ReportSummary):
    image_count: int


class QueuePage(BaseModel):
    data: list[QueueItem]
    count: int
    limit: int
    offset: int


class Review(BaseModel):
    reviewed_by: UUID | None
    reviewed_at: datetime
    review_note: str | None


class ReviewDetail(ReportDetail):
    image_count: int
    review: Review | None


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["approve", "reject"]
    review_note: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
    ]


class DecisionResult(BaseModel):
    report_id: UUID
    status: Literal["verified", "rejected"]
    reviewed_at: datetime


def reports(caller: AdminCaller, supabase: SupabaseClient) -> Reports:
    return Reports(supabase, caller.token, caller.identity.id)


@router.get("/dashboard/summary")
async def dashboard(caller: AdminCaller, supabase: SupabaseClient) -> DashboardSummary:
    response = await supabase.request(
        "GET", "/rest/v1/rpc/moderation_summary", caller.token
    )
    if response.status_code == 403:
        raise HTTPException(403, "Administrator access required.")
    rows = decode_rows(status_check(response))
    if len(rows) != 1:
        raise unavailable()
    return DashboardSummary.model_validate(rows[0])


@router.get("/reports")
async def queue(
    query: Annotated[QueueQuery, Query()], caller: AdminCaller, supabase: SupabaseClient
) -> QueuePage:
    service = reports(caller, supabase)
    params = {"facility_id": f"eq.{query.facility_id}"} if query.facility_id else {}
    rows = await service.rows(
        TABLE,
        select=FIELDS + ",report_images(count)",
        status=f"eq.{query.status}",
        order="created_at.desc,id.desc",
        limit=query.limit,
        offset=query.offset,
        **params,
    )
    return QueuePage(
        data=[
            QueueItem(**summary(row).model_dump(), image_count=embedded_count(row))
            for row in rows
        ],
        count=len(rows),
        limit=query.limit,
        offset=query.offset,
    )


def embedded_count(row: dict) -> int:
    counts = row.get("report_images") or []
    return counts[0]["count"] if counts else 0


@router.get("/reports/{report_id}")
async def review_detail(
    report_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> ReviewDetail:
    service = reports(caller, supabase)
    row = await service.get(report_id)
    audit = (
        await service.rows(
            "/rest/v1/audit_logs",
            select="actor_id,created_at,details",
            entity_id=f"eq.{report_id}",
            entity_type="eq.accessibility_reports",
            action="eq.status_changed",
            **{"details->>new_status": f"eq.{row['status']}"},
            order="created_at.desc,id.desc",
            limit=1,
        )
        if row["status"] in ("verified", "rejected")
        else []
    )
    images = await service.rows(
        IMAGES, select="id", report_id=f"eq.{report_id}", limit=3
    )
    review = (
        Review(
            reviewed_by=audit[0]["actor_id"],
            reviewed_at=audit[0]["created_at"],
            review_note=audit[0]["details"].get("review_note"),
        )
        if audit
        else None
    )
    return ReviewDetail(
        **detail(row).model_dump(), image_count=len(images), review=review
    )


@router.get("/reports/{report_id}/images")
async def evidence(
    report_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> list[ReportImage]:
    return await reports(caller, supabase).photos(report_id)


@router.post("/reports/{report_id}/decision")
async def decide(
    report_id: UUID, body: Decision, caller: AdminCaller, supabase: SupabaseClient
) -> DecisionResult:
    response = await supabase.request(
        "POST",
        "/rest/v1/rpc/decide_accessibility_report",
        caller.token,
        json={
            "p_report_id": str(report_id),
            "p_decision": body.decision,
            "p_review_note": body.review_note,
        },
    )
    if response.status_code == 409:
        raise HTTPException(409, "This report is no longer pending.")
    if response.status_code == 404:
        raise HTTPException(404, "Report not found.")
    if response.status_code == 403:
        raise HTTPException(403, "Administrator access required.")
    rows = decode_rows(status_check(response))
    if len(rows) != 1:
        raise unavailable()
    return DecisionResult.model_validate(rows[0])
