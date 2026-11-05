from typing import Annotated

from fastapi import APIRouter, Query, Response
from fastapi.responses import JSONResponse

from app.api.routes import Caller, SupabaseClient
from app.schemas.facility import FacilityPage, FacilityQuery

router = APIRouter(prefix="/api/v1/facilities", tags=["facilities"])
Filters = Annotated[FacilityQuery, Query()]


class GeoJSONResponse(JSONResponse):
    media_type = "application/geo+json"


@router.get("", response_model_exclude_none=True)
async def facilities(
    query: Filters, caller: Caller, supabase: SupabaseClient
) -> FacilityPage:
    rows = await supabase.facilities(query, caller.token)
    return FacilityPage(
        data=rows, count=len(rows), limit=query.limit, offset=query.offset
    )


@router.get("/geojson", response_class=GeoJSONResponse)
async def geojson(
    query: Filters, caller: Caller, supabase: SupabaseClient, response: Response
):
    rows = await supabase.facilities(query, caller.token)
    response.headers["X-Result-Count"] = str(len(rows))
    response.headers["X-Limit"] = str(query.limit)
    response.headers["X-Offset"] = str(query.offset)
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": str(row.id),
                "geometry": {
                    "type": "Point",
                    "coordinates": [row.longitude, row.latitude],
                },
                "properties": row.model_dump(
                    exclude={"id", "latitude", "longitude"}, exclude_none=True
                ),
            }
            for row in rows
        ],
    }
