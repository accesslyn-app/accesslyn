from collections import Counter, defaultdict
from datetime import datetime
from statistics import median

POLICY = "reconciliation-analytics-1.0.0"
TERMINAL = {"verified", "closed_distinct", "rejected"}


def timestamp(value):
    return datetime.fromisoformat(value)


def ratio(numerator, denominator):
    return {
        "numerator": numerator,
        "denominator": denominator,
        "value": numerator / denominator if denominator else None,
    }


def aging(case, now):
    seconds = max(0, (now - timestamp(case["created_at"])).total_seconds())
    level = "none"
    if case["status"] in TERMINAL:
        level = "not_applicable"
    elif seconds >= case["critical_hours"] * 3600:
        level = "critical"
    elif seconds >= case["warning_hours"] * 3600:
        level = "warning"
    return {
        **case,
        "age_days": seconds / 86400,
        "level": level,
        "overdue_stage": {
            "proposed": "awaiting_review",
            "approved": "awaiting_application",
            "applied": "awaiting_verification",
        }.get(case["status"], "investigation")
        if level in {"warning", "critical"}
        else None,
    }


def case_filter(source, filters):
    proposals = {row["id"]: row["case_id"] for row in source["proposals"]}
    decisions = defaultdict(set)
    for row in source["decisions"]:
        decisions[proposals[row["proposal_id"]]].add(row["decision"])
    start, end = filters.get("created_from"), filters.get("created_before")
    outcome = filters.get("outcome")
    return [
        row
        for row in source["cases"]
        if all(
            str(row.get(key)) == str(filters[key])
            for key in (
                "facility_id",
                "status",
                "priority",
                "assigned_to",
                "rule_code",
            )
            if filters.get(key) is not None
        )
        and (not start or timestamp(row["created_at"]) >= start)
        and (not end or timestamp(row["created_at"]) < end)
        and (
            not outcome
            or (outcome == "verified" and row["status"] == "verified")
            or (outcome == "unverified" and row["status"] == "applied")
            or (
                outcome in {"approved", "rejected", "needs_revision"}
                and outcome in decisions[row["id"]]
            )
        )
    ]


def summarize(source, cases, now):
    ids = {case["id"] for case in cases}
    proposals = {row["id"] for row in source["proposals"] if row["case_id"] in ids}
    decisions = [row for row in source["decisions"] if row["proposal_id"] in proposals]
    statuses = Counter(case["status"] for case in cases)
    events = [row for row in source["events"] if row["case_id"] in ids]
    event_counts = Counter(row["event_type"] for row in events)
    terminal_at = {
        row["case_id"]: timestamp(row["created_at"])
        for row in events
        if row["event_type"] in {"verify", "close-distinct", "decision"}
    }
    terminal = [row for row in cases if row["status"] in TERMINAL]
    durations = [
        (terminal_at[row["id"]] - timestamp(row["created_at"])).total_seconds() / 3600
        for row in terminal
        if row["id"] in terminal_at
    ]
    levels = Counter(aging(case, now)["level"] for case in cases)
    revision_cases = {
        row["case_id"]
        for row in source["proposals"]
        if row["case_id"] in ids
        and (
            row["revision"] > 1
            or any(
                d["proposal_id"] == row["id"] and d["decision"] == "needs_revision"
                for d in decisions
            )
        )
    }
    unresolved = len(cases) - len(terminal)
    return {
        "eligible_cases": len(cases),
        "open_cases": unresolved,
        "awaiting_review": statuses["proposed"],
        "approved_unapplied": statuses["approved"],
        "awaiting_verification": statuses["applied"],
        "verified_cases": statuses["verified"],
        "closed_distinct": statuses["closed_distinct"],
        "proposal_count": len(proposals),
        "rejected_proposals": sum(row["decision"] == "rejected" for row in decisions),
        "completion_rate": ratio(len(terminal), len(cases)),
        "rework_rate": ratio(len(revision_cases), len(cases)),
        "median_resolution_hours": median(durations) if durations else None,
        "application_failure_rate": ratio(
            event_counts["apply_failed"], event_counts["apply_attempt"]
        ),
        "overdue_rate": ratio(levels["warning"] + levels["critical"], unresolved),
        "by_status": dict(sorted(statuses.items())),
        "by_age_level": dict(sorted(levels.items())),
        "by_priority": dict(sorted(Counter(row["priority"] for row in cases).items())),
        "by_investigator": dict(
            sorted(Counter(row["assigned_to"] or "unassigned" for row in cases).items())
        ),
    }


def consistency(source, integration, now):
    findings = []

    def add(code, case_id, explanation, blocking=False):
        findings.append(
            {
                "code": code,
                "source": case_id,
                "explanation": explanation,
                "severity": "blocking" if blocking else "warning",
            }
        )

    proposals = {row["id"]: row for row in source["proposals"]}
    approvals = {
        row["proposal_id"]: row
        for row in source["decisions"]
        if row["decision"] == "approved"
    }
    events = defaultdict(dict)
    for row in source["events"]:
        events[row["case_id"]][row["event_type"]] = row["details"]
    audits = defaultdict(list)
    for row in source["directory_audits"]:
        audits[row["facility_id"]].append(row)
    map_ids = {row["id"] for row in integration["public_map"]}
    directory = {row["id"]: row for row in integration["facilities"]}
    for row in directory.values():
        if (row["status"] == "verified") != (row["id"] in map_ids):
            add(
                "PUBLIC_VISIBILITY_MISMATCH",
                row["id"],
                "Map membership differs from directory visibility.",
                True,
            )
    for missing_id in sorted(map_ids - directory.keys()):
        add(
            "PUBLIC_VISIBILITY_MISMATCH",
            missing_id,
            "The map contains an unknown directory record.",
            True,
        )
    acknowledged = {
        row["case_id"]
        for row in source["escalations"]
        if row["policy_version"] == POLICY
        and row["level"] == "critical"
        and row["acknowledged_at"]
    }
    conflicts = set(source.get("quality_version_conflicts", []))
    for row in source["cases"]:
        case_id = row["id"]
        if row["status"] not in TERMINAL and row["priority"] == "P0":
            add(
                "UNRESOLVED_P0", case_id, "A P0 reconciliation case remains open.", True
            )
        level = aging(row, now)["level"]
        if level == "critical":
            add(
                "RECONCILIATION_ESCALATION_CRITICAL",
                case_id,
                "Unresolved case exceeds its critical age threshold.",
                row["priority"] == "P0" or case_id not in acknowledged,
            )
        if row["status"] not in {"applied", "verified"}:
            continue
        applied = events[case_id].get("apply", {})
        verified = events[case_id].get("verify", {})
        proposal = proposals.get(applied.get("proposal_id"))
        approval = approvals.get(applied.get("proposal_id"))
        before, after = applied.get("before") or {}, applied.get("after") or {}
        if (
            not proposal
            or not approval
            or approval["reviewer_id"] == proposal["proposed_by"]
        ):
            add(
                "HISTORICAL_REFERENCE_INVALID",
                case_id,
                "Application lacks an independently approved revision.",
                True,
            )
        elif (
            before != proposal["before_snapshot"]
            or after.get("management_version")
            != proposal["expected_facility_version"] + 1
            or any(after.get(k) != v for k, v in proposal["proposed_changes"].items())
            or any(
                before.get(k) != after.get(k)
                for k in before.keys() | after.keys()
                if k not in proposal["proposed_changes"]
                and k not in {"management_version", "updated_at"}
            )
        ):
            add(
                "CORRECTION_VERSION_MISMATCH",
                case_id,
                "Applied snapshot differs from the authorized revision.",
                True,
            )
        if not applied or not any(
            a["before"] == before and a["after"] == after
            for a in audits[row["facility_id"]]
        ):
            add(
                "APPLICATION_AUDIT_MISSING",
                case_id,
                "The directory audit does not match the correction snapshots.",
                True,
            )
        if row["status"] == "applied":
            add(
                "UNVERIFIED_CORRECTION",
                case_id,
                "An applied correction is awaiting verification.",
                row["priority"] == "P0" or level == "critical",
            )
            if row["current_version"] != after.get("management_version"):
                add(
                    "CORRECTION_VERSION_MISMATCH",
                    case_id,
                    "The directory changed before the correction was verified.",
                    True,
                )
        if (
            not verified
            or case_id in conflicts
            or verified.get("run_id") not in source["quality_runs"]
            or verified.get("after") != after
        ):
            add(
                "QUALITY_REEVALUATION_PENDING",
                case_id,
                "A matching post-correction quality run is required.",
                row["status"] == "verified",
            )
    return sorted(findings, key=lambda row: (row["code"], row["source"]))
