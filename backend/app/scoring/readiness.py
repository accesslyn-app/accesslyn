"""Deterministic internal workflow assessment; no publication authority."""

import hashlib
import json
from collections import Counter
from datetime import UTC, datetime

POLICY = "remediation-policy-1.0.0"
READINESS = "readiness-1.0.0"
THRESHOLDS = {"p0": (4, 12), "p1": (24, 72), "p2": (72, 168), "p3": (168, 336)}
TERMINAL = {"resolved", "dismissed"}


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def date(value):
    return datetime.fromisoformat(value).astimezone(UTC)


def age_case(case, events, now):
    history = [e for e in events if e["case_id"] == case["id"]]
    transitions = [e for e in history if e.get("previous_status") != e["new_status"]]
    reopenings = [e for e in transitions if e["new_status"] == "reopened"]
    episode = max(reopenings, key=lambda e: (e["created_at"], e["id"]), default=None)
    hours = max(0, (now - date(case["created_at"])).total_seconds() / 3600)
    state_at = max(
        [date(e["created_at"]) for e in transitions] + [date(case["created_at"])]
    )
    warning, critical = THRESHOLDS[case["priority"]]
    level = (
        "not_applicable"
        if case["status"] in TERMINAL
        else "critical"
        if hours >= critical
        else "warning"
        if hours >= warning
        else "none"
    )
    return {
        **case,
        "age_hours": hours,
        "state_age_hours": max(0, (now - state_at).total_seconds() / 3600),
        "level": level,
        "cycle": episode["id"] if episode else "initial",
        "age_bucket": "under_1d"
        if hours < 24
        else "1_3d"
        if hours < 72
        else "3_7d"
        if hours < 168
        else "7d_plus",
        "reopen_count": len(reopenings),
    }


def rate(n, d):
    return {
        "numerator": n,
        "denominator": d,
        "percent": round(100 * n / d, 2) if d else None,
    }


def analytics(source, now):
    cases = [age_case(c, source["events"], now) for c in source["cases"]]
    opened = [c for c in cases if c["status"] not in TERMINAL]
    resolved = [c for c in cases if c["status"] == "resolved"]
    durations = []
    for c in resolved:
        stamps = [
            date(e["created_at"])
            for e in source["events"]
            if e["case_id"] == c["id"]
            and e["new_status"] == "resolved"
            and e.get("previous_status") != "resolved"
        ]
        if stamps:
            durations.append(
                max(0, (max(stamps) - date(c["created_at"])).total_seconds() / 3600)
            )
    return {
        "policy_version": POLICY,
        "calculated_at": now.isoformat(),
        "reporting_window": "all_time_current_population",
        "total": len(cases),
        "cases": cases,
        "by_status": dict(Counter(c["status"] for c in cases)),
        "by_priority": dict(Counter(c["priority"] for c in cases)),
        "by_owner": dict(Counter(c["owner_id"] or "unassigned" for c in cases)),
        "by_age": dict(Counter(c["age_bucket"] for c in opened)),
        "overdue": rate(
            sum(c["level"] in {"warning", "critical"} for c in opened), len(opened)
        ),
        "resolution": rate(
            len(resolved), sum(c["status"] != "dismissed" for c in cases)
        ),
        "reopen": rate(
            len(
                {
                    v["case_id"]
                    for v in source["validations"]
                    if v["decision"] == "rejected"
                }
            ),
            len({a["case_id"] for a in source["attempts"]}),
        ),
        "mean_resolution_hours": sum(durations) / len(durations) if durations else None,
        "resolved_duration_count": len(durations),
        "missing_resolution_history": len(resolved) - len(durations),
    }


def readiness(source, report, attestations):
    blockers = []

    def block(code, ref, critical=True):
        blockers.append(
            {
                "code": code,
                "source": ref,
                "severity": "blocking" if critical else "attention",
            }
        )

    for key in ("test_health", "security", "remediation_integrity", "data_boundaries"):
        if attestations.get(key, {}).get("status") != "passed":
            block("EVIDENCE_MISSING_OR_FAILED", key)
    for day in ("day20", "day21"):
        if attestations.get(day, {}).get("status") != "accepted":
            block("OWNER_ACCEPTANCE_PENDING", day)
    evidence = source["review_evidence"]
    if not evidence:
        block("REVIEW_EVIDENCE_MISSING", "scoring-reviews")
    for item in evidence:
        try:
            raw = item["canonical_manifest"]
            valid = (
                hashlib.sha256(raw.encode()).hexdigest() == item["manifest_sha256"]
                and json.loads(raw) == item["manifest"]
            )
        except (KeyError, TypeError, ValueError, AttributeError):
            valid = False
        if not valid:
            block("REVIEW_INTEGRITY_FAILED", item.get("id", "scoring-reviews"))
    acknowledged = {a["event_id"] for a in source["acknowledgments"]}
    for case in report["cases"]:
        if case["status"] in TERMINAL:
            continue
        if case["priority"] == "p0":
            block("UNRESOLVED_P0", case["id"])
        if case["level"] == "critical":
            matching = [
                e
                for e in source["escalations"]
                if e["case_id"] == case["id"]
                and e["level"] == "critical"
                and e["cycle"] == case["cycle"]
                and e["policy_version"] == POLICY
            ]
            if not any(e["id"] in acknowledged for e in matching):
                block("UNACKNOWLEDGED_CRITICAL", case["id"])
        if case["level"] in {"warning", "critical"}:
            block("OVERDUE_CASE", case["id"], False)
        elif case["priority"] == "p1":
            block("UNRESOLVED_P1", case["id"], False)
    inputs = {
        "source_fingerprint": source["fingerprint"],
        "policy": POLICY,
        "thresholds": THRESHOLDS,
        "readiness_policy": READINESS,
        "attestations": attestations,
        "aging": [
            {
                "id": c["id"],
                "level": c["level"],
                "cycle": c["cycle"],
                "age_bucket": c["age_bucket"],
            }
            for c in report["cases"]
        ],
    }
    status = (
        "blocked"
        if any(b["severity"] == "blocking" for b in blockers)
        else "needs_attention"
        if blockers
        else "ready_for_internal_review"
    )
    return {
        "policy_version": READINESS,
        "input_fingerprint": digest(inputs),
        "source_fingerprint": source["fingerprint"],
        "status": status,
        "blockers": blockers,
        "metrics": {
            k: v for k, v in report.items() if k not in {"cases", "calculated_at"}
        },
        "provenance": inputs,
        "calculated_at": report["calculated_at"],
        "deployment_allowed": False,
        "public_scoring_allowed": False,
    }
