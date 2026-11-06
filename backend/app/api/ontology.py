from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.api.routes import AdminCaller, Caller, SupabaseClient
from app.ontology.engine import (
    Evaluation,
    OntologyMetadata,
    Rule,
    evaluate_feature,
    load_assets,
)
from app.schemas.facility import FeatureType

router = APIRouter(prefix="/api/v1", tags=["ontology"])


class RulePage(BaseModel):
    catalog_version: str
    rules: list[Rule]


class FacilityEvaluation(BaseModel):
    facility_id: UUID
    facility_name: str
    ontology_version: str
    catalog_version: str
    results: list[Evaluation]


def assets():
    try:
        return load_assets()
    except (OSError, ValueError) as error:
        raise HTTPException(
            503, "Accessibility rule catalog is temporarily unavailable."
        ) from error


@router.get("/ontology")
def ontology(_caller: Caller) -> OntologyMetadata:
    return assets()[0]


@router.get("/ontology/rules")
def rules(_caller: Caller, feature_type: FeatureType | None = None) -> RulePage:
    _, catalog = assets()
    return RulePage(
        catalog_version=catalog.version,
        rules=[
            rule
            for rule in catalog.rules
            if feature_type is None or rule.feature_type == feature_type
        ],
    )


@router.get("/facilities/{facility_id}/accessibility-evaluation")
async def evaluate(
    facility_id: UUID, caller: AdminCaller, supabase: SupabaseClient
) -> FacilityEvaluation:
    metadata, catalog = assets()
    facility = await supabase.facility_detail(facility_id, caller.token)
    features = await supabase.facility_features(
        facility_id, caller.token, check_facility=False
    )
    results = []
    for feature in features:
        if not feature.published_at or not feature.published_fields:
            continue
        measurements = {
            key: value
            for key, value in feature.details.items()
            if key in feature.published_fields
        }
        availability = (
            feature.is_available if "is_available" in feature.published_fields else None
        )
        results.extend(
            evaluate_feature(feature.feature_type, measurements, availability, catalog)
        )
    return FacilityEvaluation(
        facility_id=facility.id,
        facility_name=facility.name,
        ontology_version=metadata.ontology_version,
        catalog_version=catalog.version,
        results=results,
    )
