from io import BytesIO
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Path, Query, Request
from PIL import Image
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.api.routes import Caller, SupabaseClient
from app.db.reports import Reports, detail
from app.schemas.report import ReportDetail, ReportImage, ReportInput, ReportPage

router = APIRouter(prefix="/api/v1", tags=["reports"])
MAX_PHOTO_BYTES = 5 * 1024 * 1024
MIME_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}


class HistoryQuery(BaseModel):
    limit: int = Field(20, ge=1, le=100)
    offset: int = Field(0, ge=0, le=10000)


def client(caller: Caller, supabase: SupabaseClient) -> Reports:
    return Reports(supabase, caller.token, caller.identity.id)


@router.post("/facilities/{facility_id}/reports", status_code=201)
async def create_report(
    facility_id: UUID, form: ReportInput, caller: Caller, supabase: SupabaseClient
) -> ReportDetail:
    return await client(caller, supabase).create(facility_id, form)


@router.get("/reports/me")
async def my_reports(
    query: Annotated[HistoryQuery, Query()], caller: Caller, supabase: SupabaseClient
) -> ReportPage:
    rows = await client(caller, supabase).history(query.limit, query.offset)
    return ReportPage(
        data=rows, count=len(rows), limit=query.limit, offset=query.offset
    )


@router.get("/reports/{report_id}")
async def report_detail(
    report_id: UUID, caller: Caller, supabase: SupabaseClient
) -> ReportDetail:
    return detail(await client(caller, supabase).get(report_id))


@router.get("/reports/{report_id}/images")
async def images(
    report_id: UUID, caller: Caller, supabase: SupabaseClient
) -> list[ReportImage]:
    return await client(caller, supabase).photos(report_id)


def validate_image(content: bytes) -> str:
    try:
        with Image.open(BytesIO(content), formats=list(MIME_TYPES)) as image:
            if image.width * image.height > 24_000_000 or getattr(
                image, "is_animated", False
            ):
                raise ValueError
            mime = MIME_TYPES[image.format]
            image.verify()
        with Image.open(BytesIO(content), formats=list(MIME_TYPES)) as image:
            image.load()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as error:
        raise HTTPException(415, "Choose a valid JPEG, PNG, or WebP photo.") from error
    return mime


@router.put("/reports/{report_id}/images/{slot}", status_code=201)
async def upload_image(
    report_id: UUID,
    slot: Annotated[int, Path(ge=1, le=3)],
    request: Request,
    caller: Caller,
    supabase: SupabaseClient,
):
    service = client(caller, supabase)
    # Check ownership before reading or decoding image content.
    await service.get(report_id, owned=True)
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > MAX_PHOTO_BYTES:
            raise HTTPException(413, "Photos must be 5 MB or smaller.")
        content.extend(chunk)
    image = bytes(content)

    mime = await run_in_threadpool(validate_image, image)
    return await service.upload(report_id, slot, image, mime)
