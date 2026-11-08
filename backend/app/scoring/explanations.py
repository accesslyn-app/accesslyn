"""Read-only explanations: never recalculate or rewrite historical scores."""

from typing import Literal

from pydantic import BaseModel

from app.schemas.facility import FeatureType
from app.scoring.engine import PublicationReference, ScoreEvidence, ScoreResult

LABELS = {
    "wheelchair_ramp": "Wheelchair ramp",
    "accessible_entrance": "Accessible entrance",
}
REASONS = {
    "pass": "CATEGORY_PASS",
    "fail": "CATEGORY_FAIL",
    "unknown": "CATEGORY_UNKNOWN",
    "unsupported": "CATEGORY_UNSUPPORTED",
    "invalid_input": "CATEGORY_INVALID_INPUT",
    # Day 18's not_applicable outcome does not establish legal inapplicability.
    "not_applicable": "APPLICABILITY_UNRESOLVED",
}


class CategoryExplanation(BaseModel):
    category: FeatureType
    label: str
    applicability: Literal["published_present", "unresolved"]
    outcome: str
    included_in_score: bool
    included_in_evaluated_coverage: bool
    included_in_coverage_denominator: bool = True
    weight: int
    numerator_contribution: int | None
    reason_code: str
    rules: list[str]
    publications: list[PublicationReference]
    limitations: list[str]
    message: str


class ScoreExplanation(BaseModel):
    schema_version: Literal["1.0.0"] = "1.0.0"
    coverage_threshold: int | None
    evaluated_categories: int
    modeled_categories: int
    reason_codes: list[str]
    summary: str
    categories: list[CategoryExplanation]


def explain(result: ScoreResult, evidence: ScoreEvidence) -> ScoreExplanation:
    """Use original components and evidence, including for pre-Day-19 snapshots.

    Explanation is presentation metadata and is excluded from scoring fingerprints.
    Do not infer historical model thresholds from the currently configured model.
    """
    by_type = {feature.feature_type: feature for feature in evidence.features}
    categories = []
    for component in result.components:
        source = by_type.get(component.feature_type)
        eligible = component.contribution is not None
        categories.append(
            CategoryExplanation(
                category=component.feature_type,
                label=LABELS.get(component.feature_type, component.feature_type),
                applicability="published_present"
                if source and source.is_available is True
                else "unresolved",
                outcome=component.outcome,
                included_in_score=eligible,
                included_in_evaluated_coverage=eligible,
                weight=component.weight,
                numerator_contribution=component.weight * component.contribution
                if eligible
                else None,
                reason_code=REASONS[component.outcome],
                rules=[
                    f"{rule.rule_id}@{rule.rule_version}"
                    for rule in component.evaluations
                    if rule.rule_id
                ],
                publications=sorted(source.publications, key=lambda p: str(p.id))
                if source
                else [],
                limitations=["DEMO_RULE_LIMITATION"],
                message=component.explanation,
            )
        )
    reasons = ["DEMO_RULE_LIMITATION"]
    if not result.evaluated_weight:
        reasons.append("NO_ELIGIBLE_CATEGORIES")
    if not result.applicability_complete:
        reasons.append("APPLICABILITY_UNRESOLVED")
    threshold = 80 if result.scoring_model_version == "demo-1.0.0" else None
    if threshold is not None and result.coverage < threshold:
        reasons.append("INSUFFICIENT_COVERAGE")
    if result.status == "unsupported":
        reasons.append("CATEGORY_UNSUPPORTED")
    evaluated = sum(category.included_in_score for category in categories)
    if result.score is None:
        summary = (
            f"No numeric score. {evaluated} of {len(categories)} modeled categories "
            f"evaluated; coverage is {result.coverage:g}%. "
            "Review excluded categories and unresolved applicability."
        )
    else:
        numerator = sum(c.numerator_contribution or 0 for c in categories)
        summary = (
            f"Passing weighted contribution {numerator} / evaluated weight "
            f"{result.evaluated_weight} × 100 = {result.score:g}. "
            f"Coverage is {result.evaluated_weight} / {result.modeled_weight} "
            f"× 100 = {result.coverage:g}%."
        )
    return ScoreExplanation(
        coverage_threshold=threshold,
        evaluated_categories=evaluated,
        modeled_categories=len(categories),
        reason_codes=reasons,
        summary=summary,
        categories=categories,
    )
