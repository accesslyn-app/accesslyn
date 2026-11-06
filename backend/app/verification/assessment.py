"""Deterministic assessment of an explicitly selected evidence snapshot."""

import hashlib
import json
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, JsonValue

from app.ai.evidence import Finding
from app.ontology.engine import (
    UNITS,
    Catalog,
    Evaluation,
    evaluate_feature,
    numeric_value,
)
from app.schemas.facility import FeatureType
from app.schemas.report import MEASUREMENTS, ReportStatus

ENGINE_VERSION = "1.0.0"
Outcome = Literal[
    "consistent", "conflicting", "insufficient_evidence", "needs_human_review"
]
MOCK_MODEL_ID = "accesslyn-mock"


class Observation(BaseModel):
    is_available: bool | None
    measurements: dict[str, JsonValue]


class PublishedObservation(Observation):
    feature_id: UUID
    published_at: datetime


class AnalysisEvidence(BaseModel):
    job_id: UUID
    image_id: UUID
    model_id: str
    model_version: str
    prompt_version: str
    findings: list[Finding]


class EvidenceSnapshot(Observation):
    report_id: UUID
    report_updated_at: datetime
    facility_id: UUID
    feature_type: FeatureType
    status: ReportStatus
    image_ids: tuple[UUID, ...] = ()
    analyses: tuple[AnalysisEvidence, ...] = ()
    published: PublishedObservation | None = None


class Reason(BaseModel):
    code: str
    message: str


class Assessment(BaseModel):
    input_fingerprint: str
    engine_version: str
    ontology_version: str
    catalog_version: str
    outcome: Outcome
    reasons: list[Reason]
    evaluations: list[Evaluation]
    requires_human_review: Literal[True] = True


def compare(
    snapshot: EvidenceSnapshot, ontology_version: str, catalog: Catalog
) -> Assessment:
    image_ids = set(snapshot.image_ids)
    analysis_ids = {analysis.image_id for analysis in snapshot.analyses}
    if not analysis_ids <= image_ids or len(analysis_ids) != len(snapshot.analyses):
        raise ValueError("Select at most one analysis per attached photo.")

    evidence = snapshot.model_dump(mode="json")
    evidence["image_ids"] = sorted(evidence["image_ids"])
    evidence["analyses"].sort(key=lambda analysis: analysis["image_id"])
    canonical = json.dumps(
        [ENGINE_VERSION, ontology_version, catalog.model_dump(mode="json"), evidence],
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    )
    fingerprint = hashlib.sha256(canonical.encode()).hexdigest()
    reasons: list[Reason] = []
    evaluations = evaluate_feature(
        snapshot.feature_type,
        snapshot.measurements,
        snapshot.is_available,
        catalog,
        provisional=True,
    )

    def flag(code: str, message: str) -> None:
        reasons.append(Reason(code=code, message=message))

    unsupported = set(snapshot.measurements) - MEASUREMENTS[snapshot.feature_type]
    if unsupported:
        flag(
            "UNSUPPORTED_MEASUREMENT",
            "The report contains a property outside the feature schema.",
        )
    if not snapshot.analyses:
        flag(
            "MISSING_AI", "No completed analysis is available for the attached photos."
        )
    if any(analysis.model_id == MOCK_MODEL_ID for analysis in snapshot.analyses):
        flag(
            "MOCK_AI",
            "Mock findings are demonstration data and cannot corroborate the report.",
        )
    if snapshot.analyses and not any(
        finding.feature_type == snapshot.feature_type
        and finding.visual_presence == "present"
        for analysis in snapshot.analyses
        if analysis.model_id != MOCK_MODEL_ID
        for finding in analysis.findings
    ):
        flag(
            "NO_VISUAL_CONFIRMATION",
            "The selected analyses do not clearly show the reported feature.",
        )
    if snapshot.measurements and snapshot.analyses:
        flag(
            "AI_MEASUREMENT_UNSUPPORTED",
            "The photo findings do not independently establish physical measurements.",
        )

    evaluated_outcomes = {evaluation.outcome for evaluation in evaluations}
    if "unknown" in evaluated_outcomes:
        flag(
            "MISSING_MEASUREMENT",
            "A provisional measurement is missing for an applicable rule.",
        )
    if "unsupported" in evaluated_outcomes:
        flag(
            "RULE_UNSUPPORTED", "The catalog does not support one or more comparisons."
        )
    invalid = any(
        key in MEASUREMENTS[snapshot.feature_type]
        and numeric_value(value, UNITS[key]) is None
        for key, value in snapshot.measurements.items()
    )
    if invalid:
        flag(
            "INVALID_MEASUREMENT",
            "A reported value is outside the supported type or range.",
        )
    if any(
        e.outcome == "fail" and e.rule_status == "demonstration_only"
        for e in evaluations
    ):
        flag(
            "DEMO_THRESHOLD_DIFFERENCE",
            "A reported value differs from a demonstration threshold.",
        )

    published = snapshot.published
    comparable = False
    conflicting = False
    if published is not None:
        if snapshot.is_available is not None and published.is_available is not None:
            comparable = True
            if snapshot.is_available != published.is_available:
                conflicting = True
                flag(
                    "PUBLISHED_PRESENCE_DIFFERENCE",
                    "Reported presence differs from the published observation.",
                )
        for name in sorted(MEASUREMENTS[snapshot.feature_type]):
            reported = numeric_value(snapshot.measurements.get(name), UNITS[name])
            baseline = numeric_value(published.measurements.get(name), UNITS[name])
            if reported is not None and baseline is not None:
                comparable = True
                if reported != baseline:
                    conflicting = True
                    flag(
                        "PUBLISHED_VALUE_DIFFERENCE",
                        f"The reported {name} differs from the published value.",
                    )
    if not comparable:
        flag(
            "MISSING_BASELINE",
            "No published observation can be compared with the report.",
        )

    outcome: Outcome
    if conflicting:
        outcome = "conflicting"
    elif unsupported or invalid or "unsupported" in evaluated_outcomes:
        outcome = "needs_human_review"
    elif not comparable or "unknown" in evaluated_outcomes:
        outcome = "insufficient_evidence"
    else:
        outcome = "consistent"

    return Assessment(
        input_fingerprint=fingerprint,
        engine_version=ENGINE_VERSION,
        ontology_version=ontology_version,
        catalog_version=catalog.version,
        outcome=outcome,
        reasons=reasons,
        evaluations=evaluations,
    )
