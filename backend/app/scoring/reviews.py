"""Versioned deterministic sampling; review metrics are authoritative in SQL."""

import hashlib
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from app.scoring.engine import ScoreResult

STRATA = (
    "BOTH_PASS",
    "MIXED",
    "BOTH_FAIL",
    "INSUFFICIENT_COVERAGE",
    "UNKNOWN",
    "UNSUPPORTED",
    "INVALID_INPUT",
    "STALE",
    "HISTORICAL",
    "REPEATED_CALCULATION",
)


class Candidate(BaseModel):
    id: UUID
    facility_id: UUID
    calculated_at: datetime
    result: ScoreResult
    stale: bool
    historical: bool


def strata(candidate: Candidate) -> list[str]:
    result = candidate.result
    tags = []
    if result.score == 100:
        tags.append("BOTH_PASS")
    elif result.score == 50:
        tags.append("MIXED")
    elif result.score == 0:
        tags.append("BOTH_FAIL")
    if result.status == "insufficient_coverage":
        tags.append("INSUFFICIENT_COVERAGE")
    for outcome, tag in [
        ("unknown", "UNKNOWN"),
        ("unsupported", "UNSUPPORTED"),
        ("invalid_input", "INVALID_INPUT"),
    ]:
        if any(component.outcome == outcome for component in result.components):
            tags.append(tag)
    if candidate.stale:
        tags.append("STALE")
    if candidate.historical:
        tags.append("HISTORICAL")
    # Idempotent reuse does not persist a second snapshot or a reuse audit record.
    # Do not invent repeated-calculation evidence from a single persisted result.
    return tags


def select_sample(candidates: list[Candidate], seed: str, target: int):
    if len({c.id for c in candidates}) != len(candidates):
        raise ValueError("Duplicate snapshot candidates")
    ordered = sorted(
        candidates,
        key=lambda c: (
            hashlib.sha256(f"{seed}:{c.id}".encode()).hexdigest(),
            str(c.id),
        ),
    )
    selected = []
    for tag in STRATA:
        if any(tag in strata(c) for c in selected):
            continue
        match = next(
            (c for c in ordered if tag in strata(c) and c not in selected), None
        )
        if match and len(selected) < target:
            selected.append(match)
    selected.extend(c for c in ordered if c not in selected)
    selected = selected[:target]
    return {
        "policy": "stratified-sha256-1.0.0",
        "population_limit": 200,
        "candidate_ids": sorted(str(c.id) for c in candidates),
        "population": [
            {
                "snapshot_id": str(c.id),
                "fingerprint": c.result.input_fingerprint,
                "stratum_codes": strata(c),
                "stale": c.stale,
                "historical": c.historical,
            }
            for c in sorted(candidates, key=lambda c: str(c.id))
        ],
        "seed": seed,
        "requested": target,
        "selected_count": len(selected),
        "strata": {
            tag: "selected"
            if any(tag in strata(c) for c in selected)
            else "not_selected"
            if any(tag in strata(c) for c in candidates)
            else "unavailable"
            for tag in STRATA
        },
        "limitations": [
            "Persisted score snapshots only; no private reports or photographs.",
            "Real-world accuracy is not established by software fixtures.",
            "Repeated-calculation evidence is unavailable in the snapshot-only population.",
        ],
    }, [
        {
            "score_snapshot_id": str(c.id),
            "stratum_codes": strata(c),
            "source_kind": "authorized_facility",
        }
        for c in selected
    ]
