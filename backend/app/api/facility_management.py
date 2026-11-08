from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.api.routes import AdminCaller, SupabaseClient
from app.api.scoring_reviews import rows
from app.schemas.facility import Category

router = APIRouter(prefix="/api/v1/admin/facilities", tags=["facility management"])
Status = Literal["pending", "verified", "rejected"]
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
FIELDS = "id,name,description,category,address,latitude,longitude,status,management_version,created_at,updated_at"


class DirectoryInput(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    name: Name
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=2000)
    ] = ""
    category: Category
    address: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
    ]
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    status: Status = "pending"
    reason: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
    ]
    confirmed_public_change: bool = Field(False, strict=True)


class CreateFacility(DirectoryInput):
    request_id: UUID


class UpdateFacility(DirectoryInput):
    expected_version: int = Field(strict=True, ge=1, le=2147483647)


async def mutate(body, facility_id, caller, supabase):
    response = await supabase.worker_request(
        "POST",
        "/rest/v1/rpc/manage_facility",
        json={
            "p_actor": str(caller.identity.id),
            "p_id": str(facility_id) if facility_id else None,
            "p_payload": body.model_dump(mode="json"),
        },
    )
    if not response.is_success:
        status = response.status_code
        raise HTTPException(
            status if status in {403, 404, 409} else 422 if status == 400 else 503,
            {
                409: "Facility changed. Refresh and review it before saving again.",
                404: "Facility not found.",
                400: "Check directory data and confirm the public change.",
            }.get(status, "Facility management temporarily unavailable."),
        )
    return response.json()


@router.get("")
async def directory(
    caller: AdminCaller,
    supabase: SupabaseClient,
    status: Status | None = None,
    category: Category | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
):
    filters = {
        k: f"eq.{v}"
        for k, v in {"status": status, "category": category}.items()
        if v is not None
    }
    return {
        "data": await rows(
            "facilities",
            caller,
            supabase,
            select=FIELDS,
            order="name.asc,id.asc",
            limit=limit,
            offset=offset,
            **filters,
        )
    }


@router.post("", status_code=201)
async def create(body: CreateFacility, caller: AdminCaller, supabase: SupabaseClient):
    return await mutate(body, None, caller, supabase)


@router.get("/{facility_id}")
async def detail(facility_id: UUID, caller: AdminCaller, supabase: SupabaseClient):
    found = await rows(
        "facilities", caller, supabase, id=f"eq.{facility_id}", select=FIELDS, limit=1
    )
    if not found:
        raise HTTPException(404, "Facility not found.")
    return found[0]


@router.put("/{facility_id}")
async def update(
    facility_id: UUID,
    body: UpdateFacility,
    caller: AdminCaller,
    supabase: SupabaseClient,
):
    return await mutate(body, facility_id, caller, supabase)
