import operator
from datetime import date
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal, get_args

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    field_serializer,
    model_validator,
)
from rdflib import OWL, RDF, RDFS, Graph, URIRef

from app.schemas.facility import FeatureType
from app.schemas.report import MEASUREMENTS

NAMESPACE = "https://accesslyn.example/ontology/accessibility"
ASSETS = Path(__file__).parent
UNITS = {
    "width_cm": "cm",
    "length_cm": "cm",
    "height_cm": "cm",
    "door_width_cm": "cm",
    "slope_percent": "percent",
    "is_available": "boolean",
}
OPERATORS = {"less_than_or_equal": operator.le, "greater_than_or_equal": operator.ge}
REQUIRED_CLASSES = {
    "MedicalFacility",
    "AccessibilityFeature",
    "Measurement",
    "AccessibilityRule",
    "Evidence",
    "AccessibilityReport",
    "PublicationRecord",
    "EvaluationResult",
    "StandardSource",
}
REQUIRED_RELATIONSHIPS = {
    "hasFeature",
    "hasMeasurement",
    "supportedByEvidence",
    "derivedFromReport",
    "publishedThrough",
    "definedByStandard",
    "evaluatesFeature",
    "appliesRule",
}
Version = Annotated[str, StringConstraints(pattern=r"^[0-9]+\.[0-9]+\.[0-9]+$")]
NonBlank = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Outcome = Literal[
    "pass", "fail", "unknown", "not_applicable", "invalid_input", "unsupported"
]


class Source(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    title: NonBlank
    url: HttpUrl
    section: NonBlank
    effective_date: date | None = None


class Rule(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    rule_id: Annotated[str, StringConstraints(pattern=r"^[A-Z][A-Z0-9_]+$")]
    version: Version
    feature_type: FeatureType
    property: str
    operator: Literal["less_than_or_equal", "greater_than_or_equal"] | None
    threshold: Decimal | None = Field(allow_inf_nan=False)
    unit: Literal["cm", "percent", "boolean"]
    jurisdiction: NonBlank
    status: Literal["active", "research_pending", "demonstration_only"]
    source: Source
    applicability: NonBlank
    explanation: NonBlank
    enabled_for_legal_compliance: Literal[False] = False

    @field_serializer("threshold", when_used="json")
    def serialize_threshold(self, value: Decimal | None) -> float | None:
        return float(value) if value is not None else None

    @model_validator(mode="after")
    def validate_definition(self):
        if self.property not in (MEASUREMENTS[self.feature_type] | {"is_available"}):
            raise ValueError("Rule property does not belong to the target feature.")
        if self.unit != UNITS[self.property]:
            raise ValueError("Rule unit does not match the property's canonical unit.")
        if self.status == "research_pending":
            if self.operator is not None or self.threshold is not None:
                raise ValueError(
                    "Research-pending rules cannot have an executable threshold."
                )
        elif self.operator is None or self.threshold is None or self.unit == "boolean":
            raise ValueError("Executable rules require a numeric comparison.")
        if (
            self.threshold is not None
            and numeric_value(self.threshold, self.unit) is None
        ):
            raise ValueError(
                "Rule threshold is outside the supported measurement range."
            )
        return self


class Catalog(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    version: Version
    rules: tuple[Rule, ...]

    @model_validator(mode="after")
    def unique_rules(self):
        keys = {(rule.rule_id, rule.version) for rule in self.rules}
        if len(keys) != len(self.rules) or not keys:
            raise ValueError("Rule catalog must contain unique rule IDs and versions.")
        return self


class OntologyMetadata(BaseModel):
    namespace: str
    ontology_version: Version
    catalog_version: Version
    classes: list[str]
    relationships: list[str]
    feature_types: list[FeatureType]


class Evaluation(BaseModel):
    feature_type: FeatureType
    rule_id: str | None = None
    rule_version: str | None = None
    outcome: Outcome
    property: str | None = None
    applicability: str | None = None
    input_value: float | bool | None = None
    unit: str | None = None
    operator: str | None = None
    threshold: float | None = None
    jurisdiction: str | None = None
    rule_status: str | None = None
    source: Source | None = None
    explanation: str
    is_legal_compliance_result: Literal[False] = False


@lru_cache
def load_assets() -> tuple[OntologyMetadata, Catalog]:
    catalog = Catalog.model_validate_json(
        (ASSETS / "rules.json").read_text(encoding="utf-8")
    )
    try:
        graph = Graph().parse(ASSETS / "accessibility.ttl", format="turtle")
    except Exception as error:
        raise ValueError("Ontology Turtle could not be parsed.") from error

    def terms(kind):
        prefix = NAMESPACE + "#"
        return {
            str(term).removeprefix(prefix)
            for term in graph.subjects(RDF.type, kind)
            if str(term).startswith(prefix)
        }

    classes = terms(OWL.Class)
    relationships = terms(OWL.ObjectProperty)
    if not REQUIRED_CLASSES <= classes or not REQUIRED_RELATIONSHIPS <= relationships:
        raise ValueError("Ontology is missing required vocabulary.")
    for term in relationships:
        predicate = URIRef(f"{NAMESPACE}#{term}")
        for relation in (RDFS.domain, RDFS.range):
            if (
                str(graph.value(predicate, relation)).removeprefix(NAMESPACE + "#")
                not in classes
            ):
                raise ValueError(
                    f"Ontology relationship has an undefined class: {term}"
                )
    version = graph.value(URIRef(NAMESPACE), OWL.versionInfo)
    return OntologyMetadata(
        namespace=NAMESPACE + "#",
        ontology_version=str(version),
        catalog_version=catalog.version,
        classes=sorted(classes),
        relationships=sorted(relationships),
        feature_types=list(get_args(FeatureType)),
    ), catalog


def numeric_value(value: object, unit: str) -> Decimal | None:
    if type(value) not in (int, float, Decimal):
        return None
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        return None
    if not number.is_finite():
        return None
    if unit == "percent":
        return number if 0 <= number <= 100 else None
    return number if 0 < number <= 10000 else None


def evaluate_feature(
    feature_type: FeatureType,
    measurements: dict[str, object],
    availability: bool | None,
    catalog: Catalog,
    *,
    provisional: bool = False,
) -> list[Evaluation]:
    rules = [rule for rule in catalog.rules if rule.feature_type == feature_type]
    if not rules:
        return [
            Evaluation(
                feature_type=feature_type,
                outcome="unsupported",
                explanation="This feature has no rule in the current catalog.",
            )
        ]

    results = []
    for rule in rules:
        raw = (
            availability
            if rule.property == "is_available"
            else measurements.get(rule.property)
        )
        observed = (
            (raw if type(raw) is bool else None)
            if rule.unit == "boolean"
            else numeric_value(raw, rule.unit)
        )
        outcome: Outcome
        if availability is False and rule.property != "is_available":
            outcome, explanation = (
                "not_applicable",
                "The report describes this feature as absent."
                if provisional
                else "This feature was published as absent.",
            )
        elif raw is not None and observed is None:
            outcome, explanation = (
                "invalid_input",
                "The recorded value has the wrong type or is out of range.",
            )
        elif rule.status == "research_pending":
            outcome, explanation = "unsupported", rule.explanation
        elif observed is None:
            outcome, explanation = (
                "unknown",
                "No reported measurement is available for this rule."
                if provisional
                else "No published measurement is available for this rule.",
            )
        else:
            assert rule.operator is not None and rule.threshold is not None
            matched = OPERATORS[rule.operator](observed, rule.threshold)
            outcome = "pass" if matched else "fail"
            explanation = f"{rule.explanation} The recorded value {'meets' if matched else 'does not meet'} the comparison threshold."
        results.append(
            Evaluation(
                feature_type=feature_type,
                property=rule.property,
                applicability=rule.applicability,
                rule_id=rule.rule_id,
                rule_version=rule.version,
                outcome=outcome,
                input_value=float(observed)
                if isinstance(observed, Decimal)
                else observed,
                unit=rule.unit,
                operator=rule.operator,
                threshold=float(rule.threshold) if rule.threshold is not None else None,
                jurisdiction=rule.jurisdiction,
                rule_status=rule.status,
                source=rule.source,
                explanation=explanation,
            )
        )
    return results
