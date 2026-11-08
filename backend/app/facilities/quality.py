"""Advisory directory checks; never mutate facility data."""

import hashlib
import json
import math
import re
import unicodedata
from difflib import SequenceMatcher
from itertools import combinations

POLICY = "facility-quality-1.0.0"


def normalize(text):
    return " ".join(
        re.sub(
            r"[^\w\s]", " ", unicodedata.normalize("NFKC", text or "").casefold()
        ).split()
    )


def coordinates(f):
    lat, lon = f.get("latitude"), f.get("longitude")
    return (
        (lat, lon)
        if all(
            isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
            for v in (lat, lon)
        )
        and -90 <= lat <= 90
        and -180 <= lon <= 180
        else None
    )


def distance(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 6371008.8 * 2 * math.asin(math.sqrt(min(1, max(0, h))))


def evaluate(source):
    facilities = sorted(source["facilities"], key=lambda f: f["id"])
    findings = []

    def add(f, code, severity, why, candidate=None):
        findings.append(
            {
                "facility_id": f["id"],
                "candidate_facility_id": candidate["id"] if candidate else None,
                "rule_code": code,
                "severity": severity,
                "facility_version": f["management_version"],
                "candidate_version": candidate["management_version"]
                if candidate
                else None,
                "explanation": why,
            }
        )

    for f in facilities:
        name = normalize(f.get("name"))
        address = normalize(f.get("address"))
        point = coordinates(f)
        if not name:
            add(
                f,
                "MISSING_NAME",
                "high",
                {"reason": "Name is empty after normalization."},
            )
        elif (
            name
            in {"test", "test facility", "unknown", "untitled", "placeholder", "n a"}
            or len(name) < 3
        ):
            add(
                f,
                "SUSPICIOUS_NAME",
                "medium",
                {
                    "reason": "Name matches a placeholder or contains fewer than three normalized characters."
                },
            )
        if f.get("latitude") is None or f.get("longitude") is None:
            add(
                f,
                "MISSING_COORDINATES",
                "high",
                {"reason": "Both decimal coordinates are required."},
            )
        elif not point:
            add(
                f,
                "INVALID_COORDINATES",
                "high",
                {
                    "reason": "Coordinates must be finite and within geographic bounds; check latitude/longitude ordering."
                },
            )
        elif abs(point[0]) < 0.000001 and abs(point[1]) < 0.000001:
            add(
                f,
                "SUSPICIOUS_COORDINATES",
                "medium",
                {
                    "reason": "Location is within approximately 0.2m of (0,0); verify the source. This is not automatically invalid."
                },
            )
        if len(address) < 8 or not any(c.isdigit() for c in address):
            add(
                f,
                "INCOMPLETE_ADDRESS",
                "medium",
                {
                    "reason": "Demonstration address heuristic expects at least eight normalized characters and a building number; legitimate unnumbered addresses require human review."
                },
            )
        if not (f.get("description") or "").strip():
            add(
                f,
                "INCOMPLETE_METADATA",
                "low",
                {"reason": "Recommended description is missing."},
            )
    for a, b in combinations(facilities, 2):
        ac, bc = coordinates(a), coordinates(b)
        if not ac or not bc:
            continue
        meters = distance(ac, bc)
        an, bn = normalize(a.get("name")), normalize(b.get("name"))
        aa, ba = normalize(a.get("address")), normalize(b.get("address"))
        similarity = (
            SequenceMatcher(None, an, bn, autojunk=False).ratio() if an and bn else 0
        )
        exact = bool(an and an == bn and aa and aa == ba and meters <= 1)
        address_match = bool(len(aa) >= 8 and aa == ba)
        if exact or (meters <= 100 and (similarity >= 0.82 or address_match)):
            add(
                a,
                "EXACT_DUPLICATE" if exact else "POSSIBLE_DUPLICATE",
                "high" if exact else "medium",
                {
                    "reason": "Compare names, address and location. Shared campuses may be legitimate separate records.",
                    "distance_m": round(meters, 3),
                    "name_similarity": round(similarity, 4),
                    "address_match": address_match,
                    "proximity_band": "0_25m" if meters <= 25 else "25_100m",
                    "automatic_merge": False,
                },
                b,
            )
    fingerprint = hashlib.sha256(
        json.dumps(
            {"policy_version": POLICY, "source_fingerprint": source["fingerprint"]},
            sort_keys=True,
            separators=(",", ":"),
        ).encode()
    ).hexdigest()
    return {
        "policy_version": POLICY,
        "input_fingerprint": fingerprint,
        "source_fingerprint": source["fingerprint"],
        "evaluated_count": len(facilities),
        "finding_count": len(findings),
        "findings": findings,
    }
