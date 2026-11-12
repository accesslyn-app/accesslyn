"""Read-only cross-workflow integrity assessment."""

import hashlib
import json
from datetime import UTC, datetime

from app.scoring.readiness import analytics, digest, readiness

POLICY = "demonstration-readiness-1.0.0"


def check(source):
    findings = []

    def add(code, ref, reason, blocking=False):
        findings.append(
            {
                "code": code,
                "source": ref,
                "severity": "blocking" if blocking else "warning",
                "explanation": reason,
                "recommendation": "Inspect the referenced source; correct only through its authorized workflow.",
            }
        )

    controls = source.get("security_controls", {})
    for name in ("direct_facility_dml_revoked", "quality_rls", "report_rls"):
        if controls.get(name) is not True:
            add(
                "PUBLIC_VISIBILITY_VIOLATION",
                name,
                "Required database access boundary is missing or not verified.",
                True,
            )
    facilities = {x["id"]: x for x in source["facilities"]}
    scores = {x["id"]: x for x in source["scores"]}
    batches = {x["id"]: x for x in source["batches"]}
    reviews = {x["id"]: x for x in source["review_evidence"]}
    attempts = {x["id"]: x for x in source["attempts"]}
    for row in source["public_map"]:
        if row["id"] not in facilities or facilities[row["id"]]["status"] != "verified":
            add(
                "PUBLIC_VISIBILITY_VIOLATION",
                row["id"],
                "Ineligible location appears in discovery.",
                True,
            )
    for score in scores.values():
        facility = facilities.get(score["facility_id"])
        if not facility:
            add("DANGLING_REFERENCE", score["id"], "Score facility is missing.", True)
        if score.get("source_version") != source["score_versions"].get(
            score["facility_id"]
        ):
            add(
                "STALE_SCORING_SNAPSHOT",
                score["id"],
                "Historical score differs from current published evidence; do not overwrite history.",
            )
        if score.get("result", {}).get("input_fingerprint") != score.get(
            "input_fingerprint"
        ):
            add(
                "SOURCE_VERSION_MISMATCH",
                score["id"],
                "Stored result fingerprint disagrees with score metadata.",
                True,
            )
    for item in source["review_items"]:
        if item["score_snapshot_id"] not in scores or item["batch_id"] not in batches:
            add(
                "DANGLING_REFERENCE",
                item["id"],
                "Review source snapshot/batch is missing.",
                True,
            )
    for evidence in reviews.values():
        try:
            valid = (
                hashlib.sha256(evidence["canonical_manifest"].encode()).hexdigest()
                == evidence["manifest_sha256"]
                and json.loads(evidence["canonical_manifest"]) == evidence["manifest"]
            )
        except (KeyError, ValueError, TypeError, AttributeError):
            valid = False
        if not valid:
            add(
                "REVIEW_EVIDENCE_HASH_MISMATCH",
                evidence["id"],
                "Finalized review hash does not verify.",
                True,
            )
        if batches.get(evidence["batch_id"], {}).get("status") != "finalized":
            add(
                "SOURCE_VERSION_MISMATCH",
                evidence["id"],
                "Evidence batch is not finalized.",
                True,
            )
    for case in source["cases"]:
        evidence = reviews.get(case["source_evidence_id"], {})
        frozen = [
            i
            for i in evidence.get("manifest", {}).get("items", [])
            if i.get("item_id") == case["source_review_item_id"]
            and i.get("feedback", {}).get("id") == case["source_feedback_id"]
            and case["source_issue_code"]
            in i.get("feedback", {}).get("issue_codes", [])
        ]
        if not frozen or evidence.get("batch_id") != case["source_batch_id"]:
            add(
                "REMEDIATION_SOURCE_INVALID",
                case["id"],
                "Case is not bound to exact finalized feedback.",
                True,
            )
    for v in source["validations"]:
        attempt = attempts.get(v["attempt_id"])
        if (
            not attempt
            or attempt["case_id"] != v["case_id"]
            or attempt["resolution_version"] != v["resolution_version"]
        ):
            add(
                "DANGLING_REFERENCE",
                v["id"],
                "Validation attempt/version binding is invalid.",
                True,
            )
        elif attempt["submitted_by"] == v["reviewer_id"]:
            add(
                "REMEDIATION_SOURCE_INVALID",
                v["id"],
                "Resolution submitter validated own attempt.",
                True,
            )
    cases = {c["id"]: c for c in source["cases"]}
    for e in source["escalations"]:
        if e["case_id"] not in cases:
            add("DANGLING_REFERENCE", e["id"], "Escalation case is missing.", True)
        elif e["cycle"] != "initial" and not any(
            x["id"] == e["cycle"]
            and x["case_id"] == e["case_id"]
            and x["new_status"] == "reopened"
            for x in source["events"]
        ):
            add(
                "ESCALATION_STATE_MISMATCH",
                e["id"],
                "Escalation episode has no corresponding reopening.",
                True,
            )
    for q in source["quality_findings"]:
        f = facilities.get(q["facility_id"])
        candidate = facilities.get(q.get("candidate_facility_id"))
        if not f or (q.get("candidate_facility_id") and not candidate):
            add(
                "DANGLING_REFERENCE",
                q["id"],
                "Quality source facility is missing.",
                True,
            )
        elif f["management_version"] != q["facility_version"] or (
            candidate and candidate["management_version"] != q["candidate_version"]
        ):
            add(
                "QUALITY_FINDING_STALE",
                q["id"],
                "Quality result predates a facility edit.",
            )
    reports = {r["id"]: r for r in source["reports"]}
    for publication in source["publications"]:
        if (
            publication["report_id"] not in reports
            or reports[publication["report_id"]]["status"] != "approved"
        ):
            add(
                "SOURCE_VERSION_MISMATCH",
                publication["id"],
                "Publication provenance is not bound to approved moderation.",
                True,
            )
    for snapshot in source["readiness_snapshots"]:
        try:
            valid = (
                hashlib.sha256(snapshot["canonical_manifest"].encode()).hexdigest()
                == snapshot["manifest_sha256"]
                and json.loads(snapshot["canonical_manifest"]) == snapshot["manifest"]
            )
        except (KeyError, ValueError, TypeError, AttributeError):
            valid = False
        if not valid:
            add(
                "REVIEW_EVIDENCE_HASH_MISMATCH",
                snapshot["id"],
                "Readiness manifest hash is invalid.",
                True,
            )
        elif (
            snapshot["manifest"].get("source_fingerprint")
            != source["readiness_fingerprint"]
        ):
            add(
                "READINESS_INPUT_STALE",
                snapshot["id"],
                "Historical readiness inputs have changed.",
            )
    return sorted(findings, key=lambda f: (f["code"], f["source"]))


def report(source, run, evidence, now=None):
    now = now or datetime.now(UTC)
    findings = check(source)
    day22source = {**source, "fingerprint": source["readiness_fingerprint"]}
    day22 = readiness(day22source, analytics(source, now), evidence)
    blockers = list(day22["blockers"])
    if evidence.get("day22", {}).get("status") != "accepted":
        blockers.append(
            {
                "code": "OWNER_ACCEPTANCE_PENDING",
                "source": "day22",
                "severity": "blocking",
            }
        )
    if not run or run["status"] != "passed":
        blockers.append(
            {
                "code": "INTEGRATION_SCENARIOS_NOT_PASSED",
                "source": run["id"] if run else "not_run",
                "severity": "blocking",
            }
        )
    blockers.extend(
        {"code": f["code"], "source": f["source"], "severity": "blocking"}
        for f in findings
        if f["severity"] == "blocking"
    )
    inputs = {
        "policy_version": POLICY,
        "source_fingerprint": source["fingerprint"],
        "run_id": run["id"] if run else None,
        "results": run["results"] if run else [],
        "attestations": evidence,
        "readiness_fingerprint": day22["input_fingerprint"],
    }
    return {
        "policy_version": POLICY,
        "input_fingerprint": digest(inputs),
        "source_fingerprint": source["fingerprint"],
        "status": "blocked"
        if any(b["severity"] == "blocking" for b in blockers)
        else "needs_attention"
        if findings or blockers
        else "ready_for_internal_review",
        "blockers": blockers,
        "findings": findings,
        "metrics": day22["metrics"],
        "provenance": inputs
        | {
            "security_controls": source.get("security_controls", {}),
            "source_counts": {
                k: len(v) for k, v in source.items() if isinstance(v, list)
            },
            "scoring_model": "demo-1.0.0",
            "migrations": "001-020; capability checks recorded in source",
            "limitations": [
                "Isolated database scenarios may remain blocked",
                "No deployment or public scoring approval",
            ],
        },
        "calculated_at": now.isoformat(),
        "deployment_allowed": False,
        "public_scoring_allowed": False,
    }
