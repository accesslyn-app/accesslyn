from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.schemas.facility import FeatureType

MEASUREMENTS = {
    "wheelchair_ramp": {"width_cm", "length_cm", "slope_percent"},
    "elevator": {"door_width_cm", "width_cm", "length_cm"},
    "accessible_entrance": {"door_width_cm"},
    "accessible_toilet": {"door_width_cm", "width_cm"},
    "tactile_paving": {"length_cm", "width_cm"},
    "handrail": {"height_cm", "length_cm"},
    "accessible_parking": {"width_cm", "length_cm"},
}
ReportStatus = Literal["pending", "under_review", "verified", "rejected"]


class ReportInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_id: UUID = Field(default_factory=uuid4)
    feature_type: FeatureType
    observation: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
    ]
    is_available: bool | None = Field(None, strict=True)
    measurements: dict[str, Annotated[float, Field(strict=True, gt=0, le=10000)]] = (
        Field(default_factory=dict)
    )

    @model_validator(mode="after")
    def valid_measurements(self):
        if not self.measurements.keys() <= MEASUREMENTS[self.feature_type]:
            raise ValueError("Use measurements supported by the selected feature.")
        if self.measurements.get("slope_percent", 0) > 100:
            raise ValueError("Slope must be at most 100 percent.")
        return self


class ReportSummary(BaseModel):
    id: UUID
    facility_id: UUID
    facility_name: str | None = None
    feature_type: str
    status: ReportStatus
    created_at: datetime


class ReportDetail(ReportSummary):
    observation: str
    is_available: bool | None = None
    measurements: dict[str, float]


class ReportPage(BaseModel):
    data: list[ReportSummary]
    count: int
    limit: int
    offset: int


class ReportImage(BaseModel):
    id: UUID
    url: str
