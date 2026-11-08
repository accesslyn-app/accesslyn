"""Internal demonstration scoring over an immutable published-data snapshot."""

import hashlib
import json
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from functools import lru_cache
from pathlib import Path
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, JsonValue, model_validator

from app.ontology.engine import Catalog, Evaluation, evaluate_feature
from app.schemas.facility import FeatureType

ENGINE_VERSION = "1.0.0"
DISCLAIMER = (
    "Internal demonstration score for ramp and entrance measurements only. "
    "Coverage refers to these two modeled categories. Human review is required. "
    "This prototype does not establish Armenian legal compliance or individual usability."
)


class RuleReference(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    rule_id: str
    version: str


class FeatureModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    feature_type: FeatureType
    weight: int = Field(strict=True, gt=0, le=100)
    mandatory_rules: tuple[RuleReference, ...] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_rules(self):
        if len({(r.rule_id, r.version) for r in self.mandatory_rules}) != len(
            self.mandatory_rules
        ):
            raise ValueError("Duplicate mandatory rule.")
        return self


class ScoringModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    version: str = Field(pattern=r"^demo-[0-9]+\.[0-9]+\.[0-9]+$")
    mode: Literal["demonstration_only"]
    minimum_coverage: int = Field(strict=True, ge=0, le=100)
    jurisdiction: str
    scope: str
    features: tuple[FeatureModel, ...] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_features(self):
        if len({f.feature_type for f in self.features}) != len(self.features):
            raise ValueError("Duplicate modeled feature.")
        return self


@lru_cache
def load_model() -> ScoringModel:
    return ScoringModel.model_validate_json(
        Path(__file__).with_name("model.json").read_text()
    )


class PublicationReference(BaseModel):
    id: UUID
    published_at: datetime


class PublishedFeature(BaseModel):
    id: UUID
    feature_type: FeatureType
    published_at: datetime
    is_available: bool | None
    measurements: dict[str, JsonValue]
    publications: tuple[PublicationReference, ...] = ()


class ScoreEvidence(BaseModel):
    facility_id: UUID
    features: tuple[PublishedFeature, ...] = ()

    @model_validator(mode="after")
    def unique_features(self):
        if len({f.feature_type for f in self.features}) != len(self.features):
            raise ValueError("Duplicate published feature.")
        return self


class Component(BaseModel):
    feature_type: FeatureType
    weight: int
    outcome: Literal[
        "pass", "fail", "unknown", "unsupported", "invalid_input", "not_applicable"
    ]
    contribution: int | None
    explanation: str
    evaluations: list[Evaluation]


class ScoreResult(BaseModel):
    facility_id: UUID
    engine_version: str = ENGINE_VERSION
    scoring_model_version: str
    ontology_version: str
    catalog_version: str
    input_fingerprint: str
    status: Literal["computed", "insufficient_coverage", "unsupported"]
    score: float | None
    coverage: float
    applicability_complete: bool
    evaluated_weight: int
    modeled_weight: int
    components: list[Component]
    outside_model: list[FeatureType]
    disclaimer: str = DISCLAIMER


def percentage(numerator: int, denominator: int) -> float:
    return float(
        (Decimal(100) * numerator / denominator).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
    )


def calculate(
    evidence: ScoreEvidence,
    model: ScoringModel,
    ontology_version: str,
    catalog: Catalog,
) -> ScoreResult:
    snapshot = evidence.model_dump(mode="json")
    snapshot["features"].sort(key=lambda f: f["feature_type"])
    for feature in snapshot["features"]:
        feature["publications"].sort(key=lambda p: p["id"])
    fingerprint = hashlib.sha256(
        json.dumps(
            [
                ENGINE_VERSION,
                model.model_dump(mode="json"),
                ontology_version,
                catalog.model_dump(mode="json"),
                snapshot,
            ],
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        ).encode()
    ).hexdigest()

    by_type = {feature.feature_type: feature for feature in evidence.features}
    components = []
    applicable = True
    for configured in model.features:
        published = by_type.get(configured.feature_type)
        rules = [
            rule
            for rule in catalog.rules
            if any(
                (rule.rule_id, rule.version) == (reference.rule_id, reference.version)
                for reference in configured.mandatory_rules
            )
        ]
        outcome = "unknown"
        explanation = "Published presence and required measurements are needed."
        evaluations = []
        if len(rules) != len(configured.mandatory_rules) or any(
            rule.feature_type != configured.feature_type
            or rule.status != model.mode
            or rule.jurisdiction != model.jurisdiction
            or rule.operator is None
            for rule in rules
        ):
            outcome, explanation = (
                "unsupported",
                "The model's mandatory rules are unavailable or ineligible.",
            )
        elif published:
            selected_catalog = Catalog(version=catalog.version, rules=tuple(rules))
            evaluations = evaluate_feature(
                configured.feature_type,
                published.measurements,
                published.is_available,
                selected_catalog,
            )
            results = {result.outcome for result in evaluations}
            if published.is_available is not True:
                applicable = False
                outcome = (
                    "not_applicable" if published.is_available is False else "unknown"
                )
                explanation = "Presence alone does not establish whether this category applies. Numeric scoring is withheld."
            elif "invalid_input" in results:
                outcome, explanation = (
                    "invalid_input",
                    "A published measurement has an invalid type or range.",
                )
            elif "unsupported" in results:
                outcome, explanation = (
                    "unsupported",
                    "An applicable rule is unsupported.",
                )
            elif "fail" in results:
                outcome, explanation = (
                    "fail",
                    "At least one mandatory demonstration rule failed.",
                )
            elif results == {"pass"}:
                outcome, explanation = (
                    "pass",
                    "All mandatory demonstration rules passed.",
                )
            else:
                explanation = "At least one mandatory published measurement is missing."
        else:
            applicable = False
        components.append(
            Component(
                feature_type=configured.feature_type,
                weight=configured.weight,
                outcome=outcome,
                contribution=1
                if outcome == "pass"
                else 0
                if outcome == "fail"
                else None,
                explanation=explanation,
                evaluations=evaluations,
            )
        )

    denominator = sum(c.weight for c in components)
    eligible = sum(c.weight for c in components if c.contribution is not None)
    successful = sum(c.weight for c in components if c.contribution == 1)
    coverage = percentage(eligible, denominator)
    status = "insufficient_coverage"
    score = None
    if (
        eligible
        and applicable
        and Decimal(100) * eligible >= Decimal(model.minimum_coverage) * denominator
    ):
        status, score = "computed", percentage(successful, eligible)
    elif all(c.outcome == "unsupported" for c in components):
        status = "unsupported"
    modeled = {feature.feature_type for feature in model.features}
    return ScoreResult(
        facility_id=evidence.facility_id,
        scoring_model_version=model.version,
        ontology_version=ontology_version,
        catalog_version=catalog.version,
        input_fingerprint=fingerprint,
        status=status,
        score=score,
        coverage=coverage,
        applicability_complete=applicable,
        evaluated_weight=eligible,
        modeled_weight=denominator,
        components=components,
        outside_model=sorted(set(by_type) - modeled),
    )
