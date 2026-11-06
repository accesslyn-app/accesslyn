import pytest
from pydantic import ValidationError

from app.ontology.engine import Catalog, evaluate_feature, load_assets


def test_ontology_loads_required_classes_and_relations():
    metadata, catalog = load_assets()
    assert metadata.ontology_version == catalog.version == "1.0.0"
    assert "PublicationRecord" in metadata.classes
    assert "definedByStandard" in metadata.relationships
    assert len(catalog.rules) == 6


@pytest.mark.parametrize(
    "changes",
    [
        {"unit": "cm"},
        {"operator": "arbitrary_expression"},
        {"source": {}},
        {"threshold": -1},
        {"enabled_for_legal_compliance": True},
    ],
)
def test_catalog_rejects_invalid_definitions(changes):
    _, catalog = load_assets()
    definition = catalog.rules[0].model_dump() | changes
    with pytest.raises(ValidationError):
        Catalog.model_validate({"version": "1.0.0", "rules": [definition]})


def test_catalog_rejects_duplicate_rule_versions():
    _, catalog = load_assets()
    with pytest.raises(ValidationError):
        Catalog(version=catalog.version, rules=(catalog.rules[0], catalog.rules[0]))


@pytest.mark.parametrize(
    ("slope", "outcome"),
    [
        (7.0, "pass"),
        (8.33, "pass"),
        (8.34, "fail"),
        (None, "unknown"),
        ("8.33", "invalid_input"),
        (101, "invalid_input"),
        (True, "invalid_input"),
        (float("inf"), "invalid_input"),
    ],
)
def test_deterministic_slope_outcomes(slope, outcome):
    _, catalog = load_assets()
    values = {"slope_percent": slope}
    result = evaluate_feature("wheelchair_ramp", values, True, catalog)
    assert result == evaluate_feature("wheelchair_ramp", values, True, catalog)
    assert result[0].outcome == outcome
    assert result[0].property == "slope_percent"
    assert result[0].rule_status == "demonstration_only"
    assert result[0].is_legal_compliance_result is False
    assert result[0].source.section == "405.2"


def test_absence_and_research_pending_have_no_compliance_result():
    _, catalog = load_assets()
    assert (
        evaluate_feature("accessible_entrance", {}, False, catalog)[0].outcome
        == "not_applicable"
    )
    assert (
        evaluate_feature("tactile_paving", {}, True, catalog)[0].outcome
        == "unsupported"
    )
    assert (
        evaluate_feature("accessible_toilet", {}, 1, catalog)[0].outcome
        == "invalid_input"
    )
    assert evaluate_feature("handrail", {}, True, catalog)[0].outcome == "unsupported"
