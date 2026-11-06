from datetime import UTC, datetime
from uuid import UUID

import pytest

from app.ontology.engine import load_assets
from app.verification.assessment import (
    AnalysisEvidence,
    EvidenceSnapshot,
    PublishedObservation,
    compare,
)

NOW = datetime(2026, 11, 6, tzinfo=UTC)
PHOTO = UUID(int=4)


def snapshot(**changes):
    fields = {
        "report_id": UUID(int=1),
        "facility_id": UUID(int=2),
        "report_updated_at": NOW,
        "status": "pending",
        "feature_type": "wheelchair_ramp",
        "is_available": True,
        "measurements": {"width_cm": 100, "slope_percent": 6},
        "published": PublishedObservation(
            feature_id=UUID(int=3),
            published_at=NOW,
            is_available=True,
            measurements={"width_cm": 100, "slope_percent": 6},
        ),
    }
    return EvidenceSnapshot(**(fields | changes))


def assess(evidence):
    metadata, catalog = load_assets()
    return compare(evidence, metadata.ontology_version, catalog)


def test_same_evidence_has_same_fingerprint_regardless_of_key_order():
    first = assess(snapshot())
    second = assess(snapshot(measurements={"slope_percent": 6, "width_cm": 100}))
    assert first == second
    assert first.outcome == "consistent"
    assert first.requires_human_review
    assert "MISSING_AI" in {reason.code for reason in first.reasons}


def test_compares_provisional_inputs_and_fingerprints_changed_evidence():
    assessment = assess(snapshot(measurements={"width_cm": 90, "slope_percent": 11}))
    assert assessment.outcome == "conflicting"
    assert assessment.input_fingerprint != assess(snapshot()).input_fingerprint
    assert {evaluation.input_value for evaluation in assessment.evaluations} == {90, 11}
    assert all(
        not evaluation.is_legal_compliance_result
        for evaluation in assessment.evaluations
    )


def test_missing_baseline_and_measurements():
    assessment = assess(snapshot(published=None, measurements={}))
    assert assessment.outcome == "insufficient_evidence"
    assert {"MISSING_BASELINE", "MISSING_MEASUREMENT"} <= {
        reason.code for reason in assessment.reasons
    }
    assert all(
        "reported" in evaluation.explanation for evaluation in assessment.evaluations
    )


def test_out_of_range_measurement_is_not_a_published_conflict():
    assessment = assess(snapshot(measurements={"width_cm": -1, "slope_percent": 6}))
    assert assessment.outcome == "needs_human_review"
    assert "INVALID_MEASUREMENT" in {reason.code for reason in assessment.reasons}


def test_rejects_unrelated_ai_evidence_and_labels_mock():
    analysis = AnalysisEvidence(
        job_id=UUID(int=5),
        image_id=PHOTO,
        model_id="accesslyn-mock",
        model_version="1",
        prompt_version="evidence-v1",
        findings=[],
    )
    with pytest.raises(ValueError, match="attached photo"):
        assess(snapshot(analyses=(analysis,)))
    result = assess(snapshot(image_ids=(PHOTO,), analyses=(analysis,)))
    assert "MOCK_AI" in {reason.code for reason in result.reasons}
