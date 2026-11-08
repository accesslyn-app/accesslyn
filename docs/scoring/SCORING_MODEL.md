# Day 18 internal accessibility scoring

Administrator demonstration prototype, model `demo-1.0.0`, engine `1.0.0`.
It is not an Armenian legal compliance assessment or a guarantee of usability.

## Inputs and model

Only explicitly published measurements and availability from verified facilities
enter this calculation. Private reports, images, AI findings, worker assessments,
and confidence values are excluded. Publication audit IDs and timestamps provide
provenance without exposing report IDs or private review notes.

| Category | Weight | Mandatory rules (version 1.0.0) |
| --- | --- | --- |
| wheelchair_ramp | 1 | RAMP_SLOPE_DEMO_001, RAMP_WIDTH_DEMO_001 |
| accessible_entrance | 1 | ENTRANCE_WIDTH_DEMO_001 |

These equal weights are unvalidated prototype choices. Other feature categories
are displayed outside the model. Coverage describes these two categories only.
Rule thresholds and source URLs are maintained in the Day 12 catalog. The
[US Access Board chapter 4](https://www.access-board.gov/ada/chapter/ch04/)
is a demonstration reference; jurisdiction must not be inferred for Yerevan.

## Calculation

A component contributes 1 only when every mandatory rule passes, and 0 when a
valid mandatory rule fails. Invalid or unsupported inputs exclude the component;
a valid failure dominates a missing measurement. Unknown values are never zero.
A component's weight is counted once, regardless of its number of rules.

Coverage = 100 × eligible weight / total modeled weight.
Score = 100 × passing eligible weight / eligible weight.

The numeric score is unavailable when no eligible weight exists, coverage is
below 80%, or applicability is incomplete. An absent category or unknown presence
cannot establish applicability; a published false presence does not establish
legal inapplicability. These cases suppress the score. Unknown and excluded
categories remain in the coverage denominator. Values use decimal half-up rounding
to two places; threshold comparisons use unrounded coverage. Two passing categories
produce score 100, coverage 100. One pass and one fail produce 50, coverage 100.
One known passing category with another missing produces no score, coverage 50.

## Persistence and security

Migration 014 adds immutable administrator-readable snapshots. Only the trusted
backend service role can call the save function; authenticated clients cannot
insert, edit, or delete snapshots. Saves atomically add an audit entry. The backend
recomputes the result and the database rechecks the published source under the
same publication locks. A changed preview returns 409. Identical model/fingerprint
saves reuse a snapshot; new saves have a five-second per-administrator limit.
Canonical SHA-256 fingerprints include evidence, provenance, full model, engine,
ontology and rule catalog versions/content. Historical records retain inputs and
results and show staleness against current evidence/model. No public rating,
report moderation, publication, or worker decision is changed by scoring.

## API and setup

All endpoints below require an administrator token and start at `/api/v1/admin`:

- GET `/facilities/{id}/accessibility-score/preview`: read-only calculation.
- POST `/facilities/{id}/accessibility-scores`: send `scoring_model_version` and
  `expected_input_fingerprint` from the preview; 201 new or 200 reused.
- GET `/facilities/{id}/accessibility-scores?limit=20&offset=0`: history.
- GET `/accessibility-scores/{id}`: saved detail and staleness.

Apply migration 014 after 013. Set `ACCESSIBILITY_SCORING_ENABLED=true` (default)
and the server-only `SUPABASE_WORKER_KEY` to enable saving. Never put that key in
Expo or Git. Disabling scoring prevents new previews/saves; history remains readable.
Run the API and Expo with a LAN-reachable API URL for phone testing.

## Testing

Automated engine/API tests cover formulas, unknown and invalid values, mandatory
rules, model validation, deterministic fingerprints, authorization and stale saves.
`database/tests/day18_scoring.sql` runs synthetic fixtures inside a rollback;
Day 11 publication/privacy regression was also rerun successfully on the shared DB.

Owner check: Admin dashboard → Internal accessibility scoring → choose a facility.
Inspect score and coverage separately, expand rule explanations, save twice to
confirm reuse, and open history. With current sparse published data, an unavailable
score is expected. Refresh after publishing a changed measurement; old snapshots
should show stale. Repeat the screen flow on web and Android. Day 18 owner testing
is pending; no device acceptance is inferred from automated exports.

## Day 19 explanations

The calculation and fingerprint contract are unchanged. Preview adds `explanation`;
saved detail adds it beside the original `result`. Legacy snapshots need no migration.
Explanation schema 1.0.0 includes threshold, summary, category labels, applicability,
score/coverage inclusion flags, denominator flags, weight, numerator contribution,
rule IDs/versions, publication references, stable reason codes and demo limitations.
`included_in_score` means eligible for the ratio; a final number may still be withheld.
The evaluated-coverage numerator differs from the modeled-coverage denominator.

Category codes: CATEGORY_PASS, CATEGORY_FAIL, CATEGORY_UNKNOWN, CATEGORY_UNSUPPORTED,
CATEGORY_INVALID_INPUT, APPLICABILITY_UNRESOLVED. Summary codes additionally include
NO_ELIGIBLE_CATEGORIES, INSUFFICIENT_COVERAGE and DEMO_RULE_LIMITATION. Staleness stays
in the existing `stale` field rather than changing historical explanation content.
False presence uses APPLICABILITY_UNRESOLVED, never a claim of legal inapplicability.
See the [Day 19 validation report](../acceptance/DAY19_SCORING_VALIDATION.md).
