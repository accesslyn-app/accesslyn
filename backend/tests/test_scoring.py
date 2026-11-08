from datetime import UTC, datetime
from uuid import UUID

import pytest
from pydantic import ValidationError

from app.ontology.engine import load_assets
from app.scoring.engine import (
    PublishedFeature,
    ScoreEvidence,
    ScoringModel,
    calculate,
    load_model,
)

NOW = datetime(2026, 11, 8, tzinfo=UTC)
FACILITY = UUID(int=1)


def evidence(ramp=None, entrance=None, ramp_available=True):
    values = []
    for i, (kind, measurements) in enumerate(
        [
            ("wheelchair_ramp", ramp),
            ("accessible_entrance", entrance),
        ],
        2,
    ):
        if measurements is not None:
            values.append(
                PublishedFeature(
                    id=UUID(int=i),
                    feature_type=kind,
                    is_available=ramp_available if i == 2 else True,
                    published_at=NOW,
                    measurements=measurements,
                )
            )
    return ScoreEvidence(facility_id=FACILITY, features=tuple(values))


def score(snapshot, model=None):
    metadata, catalog = load_assets()
    return calculate(
        snapshot, model or load_model(), metadata.ontology_version, catalog
    )


@pytest.mark.parametrize(
    ("ramp", "entrance", "expected"),
    [
        ({"slope_percent": 6, "width_cm": 100}, {"door_width_cm": 90}, 100),
        ({"slope_percent": 11, "width_cm": 80}, {"door_width_cm": 70}, 0),
        ({"slope_percent": 11, "width_cm": 100}, {"door_width_cm": 90}, 50),
    ],
)
def test_feature_aggregation_counts_ramp_once(ramp, entrance, expected):
    result = score(evidence(ramp, entrance))
    assert result.status == "computed"
    assert result.score == expected
    assert result.coverage == 100
    assert result.modeled_weight == 2
    assert all(
        not r.is_legal_compliance_result
        for c in result.components
        for r in c.evaluations
    )


def test_missing_inputs_lower_coverage_and_withhold_score():
    result = score(evidence({"slope_percent": 6, "width_cm": 100}))
    assert result.score is None
    assert result.coverage == 50
    assert result.status == "insufficient_coverage"
    assert result.components[1].outcome == "unknown"


def test_empty_data_is_unknown_with_zero_coverage():
    result = score(evidence())
    assert result.score is None and result.coverage == 0
    assert all(c.contribution is None for c in result.components)


@pytest.mark.parametrize("available", [False, None])
def test_uncertain_applicability_withholds_numeric_score(available):
    result = score(
        evidence(
            {"width_cm": 100, "slope_percent": 5}, {"door_width_cm": 90}, available
        )
    )
    assert result.score is None
    assert not result.applicability_complete


def test_invalid_values_are_excluded_even_if_another_rule_fails():
    result = score(
        evidence({"width_cm": -1, "slope_percent": 12}, {"door_width_cm": 90})
    )
    assert result.components[0].outcome == "invalid_input"
    assert result.coverage == 50 and result.score is None


def test_fail_can_determine_component_with_other_missing_measurement():
    result = score(evidence({"slope_percent": 12}, {"door_width_cm": 90}))
    assert result.score == 50
    assert result.components[0].outcome == "fail"


def test_order_independent_and_changed_input_changes_fingerprint():
    first = evidence({"width_cm": 100, "slope_percent": 5}, {"door_width_cm": 90})
    assert score(first) == score(
        first.model_copy(update={"features": tuple(reversed(first.features))})
    )
    assert (
        score(first).input_fingerprint
        != score(
            evidence({"width_cm": 101, "slope_percent": 5}, {"door_width_cm": 90})
        ).input_fingerprint
    )
    model = load_model().model_copy(update={"version": "demo-1.0.1"})
    assert score(first).input_fingerprint != score(first, model).input_fingerprint


@pytest.mark.parametrize("weight", [-1, 0, True])
def test_invalid_weights_rejected(weight):
    data = load_model().model_dump()
    data["features"][0]["weight"] = weight
    with pytest.raises(ValidationError):
        ScoringModel.model_validate(data)


def test_duplicate_categories_rejected():
    data = load_model().model_dump()
    data["features"] += (data["features"][0],)
    with pytest.raises(ValidationError):
        ScoringModel.model_validate(data)


def test_ineligible_reference_is_unsupported():
    data = load_model().model_dump()
    data["features"][0]["mandatory_rules"][0]["version"] = "9.0.0"
    result = score(
        evidence({"width_cm": 100, "slope_percent": 5}, {"door_width_cm": 90}),
        ScoringModel.model_validate(data),
    )
    assert result.components[0].outcome == "unsupported"
    assert result.score is None


def test_equal_coverage_threshold_uses_unrounded_ratio():
    model = load_model().model_copy(update={"minimum_coverage": 50})
    result = score(evidence({"width_cm": 100, "slope_percent": 5}, {}), model)
    assert result.coverage == 50 and result.score == 100


def test_weighted_average_rounds_half_up():
    data = load_model().model_dump()
    data["features"][0]["weight"] = 2
    data["features"][1]["weight"] = 1
    result = score(
        evidence({"width_cm": 100, "slope_percent": 5}, {"door_width_cm": 70}),
        ScoringModel.model_validate(data),
    )
    assert result.score == 66.67
