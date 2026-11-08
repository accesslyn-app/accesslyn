"""Day 19 synthetic matrix and exhaustive invariants, independent expected values."""

import itertools
import json
from copy import deepcopy
from pathlib import Path
from uuid import UUID

import pytest
from pydantic import ValidationError

from app.ontology.engine import load_assets
from app.scoring.engine import ScoreEvidence, calculate, load_model
from app.scoring.explanations import explain

FIXTURES = json.loads(
    (Path(__file__).parent / "fixtures/day19_scoring.json").read_text()
)


def inputs(row):
    return ScoreEvidence.model_validate(
        {
            "facility_id": str(UUID(int=1)),
            "features": [
                {
                    "id": str(UUID(int=i)),
                    "feature_type": kind,
                    "published_at": "2026-11-08T00:00:00Z",
                    "is_available": row.get("available", True) if i == 2 else True,
                    "measurements": measurements,
                    "publications": [
                        {
                            "id": str(UUID(int=i + 10)),
                            "published_at": "2026-11-08T00:00:00Z",
                        }
                    ],
                }
                for i, (kind, measurements) in enumerate(
                    [
                        ("wheelchair_ramp", row["ramp"]),
                        ("accessible_entrance", row["entrance"]),
                    ],
                    2,
                )
            ],
        }
    )


def run(row):
    metadata, catalog = load_assets()
    if row.get("unsupported"):
        catalog = catalog.model_copy(
            update={
                "rules": tuple(
                    r for r in catalog.rules if r.rule_id != "RAMP_WIDTH_DEMO_001"
                )
            }
        )
    return calculate(inputs(row), load_model(), metadata.ontology_version, catalog)


@pytest.mark.parametrize("row", FIXTURES, ids=lambda row: row["id"])
def test_representative_matrix(row):
    source = inputs(row)
    if row.get("contradictory_duplicate"):
        payload = source.model_dump()
        duplicate = deepcopy(payload["features"][0])
        duplicate["measurements"]["width_cm"] = 50
        payload["features"] += (duplicate,)
        with pytest.raises(ValidationError):
            ScoreEvidence.model_validate(payload)
        return
    before = source.model_dump_json()
    result = run(row)
    assert (result.score, result.coverage, result.components[0].outcome) == (
        row["score"],
        row["coverage"],
        row["outcome"],
    )
    explanation = explain(result, source)
    assert explanation.coverage_threshold == 80
    assert len(explanation.categories) == 2
    assert all(
        c.weight == 1 and c.included_in_coverage_denominator
        for c in explanation.categories
    )
    assert explanation.categories[0].publications[0].id == UUID(int=12)
    assert source.model_dump_json() == before
    assert result == run(row)
    baseline = run(FIXTURES[0])
    if row.get("same_as"):
        assert result.input_fingerprint == baseline.input_fingerprint
    if row.get("stale_from"):
        assert result.input_fingerprint != baseline.input_fingerprint
        assert baseline.score == 100


def test_exhaustive_bounds_determinism_and_unknown_coverage():
    for width, slope, door in itertools.product(
        [None, -1, True, 80, 100], [None, -1, True, 5, 12], [None, -1, True, 70, 90]
    ):
        row = {
            "ramp": {"width_cm": width, "slope_percent": slope},
            "entrance": {"door_width_cm": door},
        }
        result = run(row)
        assert 0 <= result.coverage <= 100
        assert result.score is None or 0 <= result.score <= 100
        assert result.score is None or result.coverage >= 80
        source = inputs(row)
        metadata, catalog = load_assets()
        reordered = source.model_copy(
            update={"features": tuple(reversed(source.features))}
        )
        assert result == calculate(
            reordered, load_model(), metadata.ontology_version, catalog
        )
        # Replacing known measurements by unknown evidence cannot increase coverage.
        missing = run({"ramp": {}, "entrance": row["entrance"]})
        assert missing.coverage <= result.coverage


def test_explanations_preserve_day18_values_and_fingerprint():
    result = run(FIXTURES[1])
    original = result.model_dump_json()
    summary = explain(result, inputs(FIXTURES[1]))
    assert [c.reason_code for c in summary.categories] == [
        "CATEGORY_PASS",
        "CATEGORY_FAIL",
    ]
    assert [c.numerator_contribution for c in summary.categories] == [1, 0]
    assert summary.reason_codes == ["DEMO_RULE_LIMITATION"]
    assert "1 / evaluated weight 2 × 100 = 50" in summary.summary
    assert result.model_dump_json() == original
    legacy = result.model_validate_json(original)
    assert explain(legacy, inputs(FIXTURES[1])) == summary


@pytest.mark.parametrize(
    ("index", "code"),
    [
        (4, "INSUFFICIENT_COVERAGE"),
        (5, "NO_ELIGIBLE_CATEGORIES"),
        (8, "APPLICABILITY_UNRESOLVED"),
    ],
)
def test_exclusion_reason_codes(index, code):
    result = run(FIXTURES[index])
    explanation = explain(result, inputs(FIXTURES[index]))
    assert code in explanation.reason_codes
    assert result.score is None
    if index == 8:
        category = explanation.categories[0]
        assert category.reason_code == "APPLICABILITY_UNRESOLVED"
        assert category.applicability == "unresolved"
        assert not category.included_in_score
        assert category.included_in_coverage_denominator


def test_changed_versions_and_provenance_change_hash_but_explanation_does_not():
    metadata, catalog = load_assets()
    source = inputs(FIXTURES[0])
    original = calculate(source, load_model(), metadata.ontology_version, catalog)
    altered = source.model_copy(
        update={
            "features": tuple(
                f.model_copy(update={"publications": ()}) for f in source.features
            )
        }
    )
    variants = [
        calculate(altered, load_model(), metadata.ontology_version, catalog),
        calculate(source, load_model(), "1.0.1", catalog),
        calculate(
            source,
            load_model(),
            metadata.ontology_version,
            catalog.model_copy(update={"version": "1.0.1"}),
        ),
        calculate(
            source,
            load_model().model_copy(update={"version": "demo-1.0.1"}),
            metadata.ontology_version,
            catalog,
        ),
    ]
    assert all(r.input_fingerprint != original.input_fingerprint for r in variants)
    assert all(r.score == original.score for r in variants)
    assert explain(variants[-1], source).coverage_threshold is None
