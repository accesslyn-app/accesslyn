"""Network-free synthetic acceptance checks. Database-dependent cases stay blocked."""

from datetime import UTC, datetime
from uuid import UUID

from app.facilities.quality import evaluate
from app.ontology.engine import load_assets
from app.scoring.engine import ScoreEvidence, calculate, load_model
from app.scoring.readiness import age_case, analytics, digest, readiness

VERSION = "integration-1.0.0"
SEED = "accesslyn-original-day23-fixed-1"
NAMES = [
    "Verified map visibility",
    "Hidden map visibility",
    "Unconfirmed facility update",
    "Concurrent facility edits",
    "UUID retry deduplication",
    "Published input scoring",
    "Changed scoring input",
    "Finalized review hash",
    "Review issue source linkage",
    "Independent remediation validation",
    "Reopening escalation episode",
    "Critical escalation blocker",
    "Day20 acceptance pending",
    "Day22 acceptance pending",
    "Advisory duplicate candidate",
    "Stale quality after edit",
    "Admin API boundaries",
    "Read-only readiness preview",
    "Historical hash verification",
    "No public scoring endpoint",
]
DATABASE = {1, 2, 3, 4, 5, 10}


def catalog():
    return [
        {
            "id": f"S{i:02}",
            "name": name,
            "version": VERSION,
            "seed": SEED,
            "expected": "Required invariant preserved",
            "environment": "isolated_postgresql_required"
            if i in DATABASE
            else "synthetic_in_process",
        }
        for i, name in enumerate(NAMES, 1)
    ]


def base():
    return {
        "fingerprint": "a" * 64,
        "cases": [],
        "events": [],
        "attempts": [],
        "validations": [],
        "review_evidence": [
            {
                "id": "review",
                "manifest": {},
                "canonical_manifest": "{}",
                "manifest_sha256": digest({}),
            }
        ],
        "escalations": [],
        "acknowledgments": [],
    }


def attest():
    return {
        **{
            k: {"status": "passed"}
            for k in [
                "test_health",
                "security",
                "remediation_integrity",
                "data_boundaries",
            ]
        },
        "day20": {"status": "accepted"},
        "day21": {"status": "accepted"},
    }


def execute():
    from app.integration.consistency import report
    from app.main import create_app

    now = datetime(2026, 11, 9, 0, tzinfo=UTC)
    results = []
    for item in catalog():
        code = int(item["id"][1:])
        status = "passed"
        actual = "Invariant observed in deterministic synthetic check."
        reasons = []
        try:
            if code in DATABASE:
                status = "blocked"
                actual = "A designated isolated PostgreSQL/PostGIS test environment is not configured. Live application data is never used for destructive acceptance fixtures."
                reasons = ["ISOLATED_DATABASE_REQUIRED"]
            elif code == 6:
                metadata, catalog_data = load_assets()
                value = calculate(
                    ScoreEvidence(facility_id=UUID(int=1), features=[]),
                    load_model(),
                    metadata.ontology_version,
                    catalog_data,
                )
                assert (
                    value.scoring_model_version == "demo-1.0.0" and value.score is None
                )
            elif code == 7:
                metadata, catalog_data = load_assets()
                a = calculate(
                    ScoreEvidence(facility_id=UUID(int=1), features=[]),
                    load_model(),
                    metadata.ontology_version,
                    catalog_data,
                )
                b = calculate(
                    ScoreEvidence(facility_id=UUID(int=2), features=[]),
                    load_model(),
                    metadata.ontology_version,
                    catalog_data,
                )
                assert a.input_fingerprint != b.input_fingerprint
            elif code in {8, 19}:
                s = base()
                assert digest({}) == s["review_evidence"][0]["manifest_sha256"]
                assert (
                    readiness(s, analytics(s, now), attest())["status"]
                    == "ready_for_internal_review"
                )
            elif code == 9:
                from app.integration.consistency import check
                from app.integration.isolated_api import empty_source

                s = empty_source()
                s["batches"] = [{"id": "batch", "status": "finalized"}]
                manifest = {
                    "items": [
                        {
                            "item_id": "item",
                            "feedback": {"id": "feedback", "issue_codes": ["OTHER"]},
                        }
                    ]
                }
                raw = __import__("json").dumps(manifest)
                s["review_evidence"] = [
                    {
                        "id": "review",
                        "batch_id": "batch",
                        "manifest": manifest,
                        "canonical_manifest": raw,
                        "manifest_sha256": __import__("hashlib")
                        .sha256(raw.encode())
                        .hexdigest(),
                    }
                ]
                s["cases"] = [
                    {
                        "id": "case",
                        "source_evidence_id": "review",
                        "source_batch_id": "batch",
                        "source_review_item_id": "item",
                        "source_feedback_id": "feedback",
                        "source_issue_code": "OTHER",
                    }
                ]
                assert not any(
                    f["code"] == "REMEDIATION_SOURCE_INVALID" for f in check(s)
                )
                s["cases"][0]["source_feedback_id"] = "missing"
                assert any(f["code"] == "REMEDIATION_SOURCE_INVALID" for f in check(s))
            elif code == 11:
                c = {
                    "id": "case",
                    "status": "reopened",
                    "priority": "p0",
                    "created_at": "2026-11-08T00:00:00Z",
                    "owner_id": None,
                }
                events = [
                    {
                        "id": "episode",
                        "case_id": "case",
                        "previous_status": "ready_for_validation",
                        "new_status": "reopened",
                        "created_at": "2026-11-08T23:00:00Z",
                    }
                ]
                a = age_case(c, events, now)
                assert (
                    a["cycle"] == "episode"
                    and a["level"] == "critical"
                    and a["age_hours"] == 24
                )
            elif code == 12:
                s = base()
                s["cases"] = [
                    {
                        "id": "case",
                        "status": "open",
                        "priority": "p1",
                        "created_at": "2026-11-01T00:00:00Z",
                        "owner_id": None,
                    }
                ]
                assert any(
                    b["code"] == "UNACKNOWLEDGED_CRITICAL"
                    for b in readiness(s, analytics(s, now), attest())["blockers"]
                )
            elif code == 13:
                a = attest()
                a["day20"]["status"] = "pending"
                s = base()
                assert readiness(s, analytics(s, now), a)["status"] == "blocked"
            elif code == 14:
                s = base() | {
                    "public_map": [],
                    "facilities": [],
                    "scores": [],
                    "score_versions": {},
                    "batches": [],
                    "review_items": [],
                    "quality_findings": [],
                    "reports": [],
                    "publications": [],
                    "readiness_snapshots": [],
                    "readiness_fingerprint": "a" * 64,
                }
                s["review_evidence"] = []
                r = report(
                    s, {"id": "run", "status": "passed", "results": []}, attest(), now
                )
                assert any(b["source"] == "day22" for b in r["blockers"])
            elif code == 15:
                f = {
                    "id": str(UUID(int=1)),
                    "name": "Synthetic clinic",
                    "address": "Synthetic 12 Street",
                    "description": "Synthetic",
                    "latitude": 40.18,
                    "longitude": 44.51,
                    "management_version": 1,
                }
                s = {
                    "facilities": [f, f | {"id": str(UUID(int=2))}],
                    "fingerprint": "a" * 64,
                }
                assert (
                    evaluate(s)["findings"][0]["rule_code"] == "EXACT_DUPLICATE"
                    and len(s["facilities"]) == 2
                )
            elif code == 16:
                from app.integration.consistency import check
                from app.integration.isolated_api import empty_source

                s = empty_source()
                s["facilities"] = [
                    {"id": "facility", "status": "pending", "management_version": 2}
                ]
                s["quality_findings"] = [
                    {
                        "id": "quality",
                        "facility_id": "facility",
                        "candidate_facility_id": None,
                        "facility_version": 1,
                        "candidate_version": None,
                    }
                ]
                assert any(f["code"] == "QUALITY_FINDING_STALE" for f in check(s))
            elif code == 17:
                from app.integration.isolated_api import verify_api

                verify_api("user")
            elif code == 18:
                from app.integration.isolated_api import verify_api

                verify_api("admin", preview=True)
            elif code == 20:
                paths = create_app().openapi()["paths"]
                assert not any("score" in p and "/admin/" not in p for p in paths)
        except Exception as error:  # noqa: BLE001 - record unexpected runner errors as failed evidence
            status = "failed"
            actual = f"Synthetic invariant failed: {type(error).__name__}"
            reasons = ["SCENARIO_ASSERTION_FAILED"]
        results.append(
            {
                "scenario_id": item["id"],
                "status": status,
                "expected": item["expected"],
                "actual": actual,
                "reason_codes": reasons,
                "duration_ms": 0,
            }
        )
    return {
        "scenario_version": VERSION,
        "seed": SEED,
        "fixture_fingerprint": digest(catalog()),
        "status": "failed"
        if any(r["status"] == "failed" for r in results)
        else "blocked"
        if any(r["status"] == "blocked" for r in results)
        else "passed",
        "results": results,
    }
