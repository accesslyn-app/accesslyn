from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.routes import Caller

router = APIRouter(prefix="/api/v1/map", tags=["map"])


class DemoMarker(BaseModel):
    id: str
    name: str
    category: Literal["hospital", "clinic", "medical_center"]
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    status: Literal["demo"] = "demo"
    is_demo: Literal[True] = True


class DemoMarkers(BaseModel):
    data: list[DemoMarker]
    source: Literal["demo"] = "demo"
    count: int


DEMO_MARKERS = (
    DemoMarker(
        id="demo-hospital-a",
        name="Accesslyn Demo Hospital A",
        category="hospital",
        latitude=40.1811,
        longitude=44.5136,
    ),
    DemoMarker(
        id="demo-clinic-b",
        name="Accesslyn Demo Clinic B",
        category="clinic",
        latitude=40.1767,
        longitude=44.4932,
    ),
    DemoMarker(
        id="demo-medical-center-c",
        name="Accesslyn Demo Medical Center C",
        category="medical_center",
        latitude=40.1914,
        longitude=44.5049,
    ),
)


@router.get("/markers")
def markers(_caller: Caller) -> DemoMarkers:
    return DemoMarkers(data=list(DEMO_MARKERS), count=len(DEMO_MARKERS))
