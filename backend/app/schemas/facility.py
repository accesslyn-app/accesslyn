from datetime import datetime
from typing import Literal, get_args
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

Category = Literal["hospital", "clinic", "pharmacy", "medical_center", "other"]


class FacilityQuery(BaseModel):
    limit: int = Field(50, ge=1, le=100)
    offset: int = Field(0, ge=0, le=10000)
    category: Category | None = None
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    radius_m: float | None = Field(None, gt=0, le=20000)
    min_lat: float | None = Field(None, ge=-90, le=90)
    min_lon: float | None = Field(None, ge=-180, le=180)
    max_lat: float | None = Field(None, ge=-90, le=90)
    max_lon: float | None = Field(None, ge=-180, le=180)

    @model_validator(mode="after")
    def validate_area(self):
        radius = (self.lat, self.lon, self.radius_m)
        bounds = (self.min_lat, self.min_lon, self.max_lat, self.max_lon)
        radius_count = sum(value is not None for value in radius)
        bounds_count = sum(value is not None for value in bounds)
        if radius_count not in (0, 3) or bounds_count not in (0, 4):
            raise ValueError("Provide all parameters for the chosen geographic search.")
        if radius_count and bounds_count:
            raise ValueError("Radius and bounding-box searches cannot be combined.")
        south, west, north, east = bounds
        if (
            south is not None
            and west is not None
            and north is not None
            and east is not None
            and not (0 < north - south <= 2 and 0 < east - west <= 2)
        ):
            raise ValueError(
                "Use ordered bounds up to 2 degrees per axis without crossing the antimeridian."
            )
        return self


class Facility(BaseModel):
    id: UUID
    name: str = Field(min_length=1)
    category: Category
    address: str | None
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    status: Literal["verified"]
    distance_m: float | None = Field(None, ge=0)


class FacilityPage(BaseModel):
    data: list[Facility]
    count: int
    limit: int
    offset: int


class FacilityDetail(Facility):
    description: str | None = None


FeatureType = Literal[
    "wheelchair_ramp",
    "elevator",
    "accessible_entrance",
    "accessible_toilet",
    "tactile_paving",
    "handrail",
    "accessible_parking",
]
Measurement = Literal[
    "width_cm", "height_cm", "length_cm", "door_width_cm", "slope_percent"
]


class AccessibilityFeature(BaseModel):
    id: UUID
    feature_type: FeatureType
    is_available: bool
    condition: Literal["good", "moderate", "poor", "unknown"] | None
    details: dict[Measurement, float] = Field(default_factory=dict)
    published_at: datetime | None = None
    published_fields: list[str] = Field(default_factory=list)

    @field_validator("details", mode="before")
    @classmethod
    def public_measurements(cls, value):
        if not isinstance(value, dict):
            return {}
        return {
            key: amount
            for key, amount in value.items()
            if key in get_args(Measurement)
            and type(amount) in (int, float)
            and 0 <= amount <= 100000
        }


class FacilityFeatures(BaseModel):
    facility_id: UUID
    features: list[AccessibilityFeature]
    count: int
