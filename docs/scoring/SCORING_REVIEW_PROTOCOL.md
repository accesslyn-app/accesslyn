# Scoring quality review protocol

Protocol `review-1.0.0`; evidence `review-evidence-1.0.0`.
This is an administrator-only review of the unchanged `demo-1.0.0` model:
published ramp and entrance data, equal weights, 80% minimum coverage.
Reviewer judgments never change scores, moderation, publication, public features
or ratings. Finalization freezes review evidence; it is not legal certification
or approval for public scoring. Deployment remains deferred.

## Sample selection

The API queries up to 200 persisted snapshots, ordered by UUID, for verified
facilities using demo-1.0.0. It never creates snapshots as a review side effect.
The default target is 12, with API bounds 1–20. All API-selected records are labeled
`authorized_facility`; isolated SQL fixtures explicitly use `synthetic`.

Selection policy `stratified-sha256-1.0.0` sorts candidates by SHA-256 of the UTF-8
string `seed:snapshot-uuid`, breaking ties with UUID. It visits these strata in
order, choosing the first candidate that covers a missing stratum, then fills
remaining slots from the sorted candidates without duplicate snapshot IDs:

1. BOTH_PASS (score 100)
2. MIXED (score 50)
3. BOTH_FAIL (score 0)
4. INSUFFICIENT_COVERAGE
5. UNKNOWN
6. UNSUPPORTED
7. INVALID_INPUT
8. STALE (published source differs)
9. HISTORICAL (a newer snapshot exists)
10. REPEATED_CALCULATION

A snapshot can cover several strata. The selection manifest records candidate IDs,
fingerprints, original classification flags, seed, requested/actual size, limitations,
and each stratum as selected, not_selected, or unavailable. It preserves the
population state needed to reproduce selection later. Repeated-calculation evidence
is unavailable in this snapshot-only population because identical saves reuse a
snapshot and do not persist a separate reuse event. Day 19 automated idempotency
checks supply software validation separately; no repeat evidence is invented.
Sparse data may yield fewer than 12 items. Synthetic cases do not establish
real-world accessibility accuracy.

## Permissions and lifecycle

All participants must already be administrators. No new account role is introduced.
The batch creator owns assignment, start, cancel and finalization. Item/feedback
reads are restricted by RLS to the creator or assigned administrator. Only the
assigned reviewer may submit feedback. All administrators can inspect batch-level
metrics and finalized evidence for comparison. Reviewer identity comes from the
verified JWT, never a feedback-body user ID.

Lifecycle: draft → in_review → finalized. Draft or in_review can instead become
cancelled. Finalized and cancelled batches cannot reopen. Corrections use a new
batch; the optional `previous_batch_id` must reference a closed batch and is
recorded in its selection manifest.

While draft, assign each item to an existing administrator UUID (or Assign to me).
Start is rejected until all items are assigned. The initial protocol uses one
assigned reviewer per item, so it does not calculate independent inter-rater
agreement or Cohen's kappa. A reviewer may also be the creator; such a review
must not be described as independent validation.

## Feedback and revisions

Independent dimensions:

| Dimension | Values |
| --- | --- |
| Correctness | correct, incorrect, uncertain |
| Explanation | clear, needs_improvement, unclear |
| Coverage | appropriate, inappropriate, uncertain |

Issue codes: FORMULA_MISMATCH, COVERAGE_MISMATCH, MISSING_EXPLANATION,
MISLEADING_EXPLANATION, INCORRECT_APPLICABILITY, STALE_SNAPSHOT,
PROVENANCE_MISSING, UNSUPPORTED_RULE_HANDLING, INVALID_INPUT_HANDLING,
UI_DISPLAY_MISMATCH, OTHER. OTHER and incorrect judgments require a comment.
Comments are limited to 2,000 characters; personal medical information,
credentials, signed URLs and private photographs must not be pasted into them.

Submit `expected_revision=0` for initial feedback, then the latest revision number.
Every accepted submission appends a row. Revision conflicts return 409 and never
overwrite prior feedback. The item page shows up to 100 latest revisions; the
append-only database retains all previous rows. Reassignment is limited to draft,
so it cannot silently replace an active reviewer after feedback exists.

## Metrics

Only the latest valid feedback per item counts. Percentages use PostgreSQL numeric
arithmetic rounded to two decimal places. Zero denominators yield null.

- Completion: 100 × reviewed / assigned items.
- Correctness: 100 × correct / (correct + incorrect); uncertain is separate.
  This is decisive judgments marked correct, not statistical reviewer agreement.
- Explanation issue rate: 100 × (needs_improvement + unclear) / reviewed.
- Coverage issue rate: 100 × inappropriate / reviewed; uncertain is separate.

A blocking item has incorrect correctness, inappropriate coverage, unclear
explanation, or one of FORMULA_MISMATCH, COVERAGE_MISMATCH,
INCORRECT_APPLICABILITY, MISLEADING_EXPLANATION, UI_DISPLAY_MISMATCH.
Finalization requires every item assigned and reviewed, with no blocking items.
Uncertain and nonblocking concerns remain visible in the frozen evidence; they do
not imply a positive approval. There is no exception or override endpoint.
`can_finalize` describes structural readiness; ownership and lifecycle are checked
again by the database on the actual request.

## Atomicity, evidence and hashing

The database takes a batch row lock before assignment, feedback, start, cancel
or finalization. It rereads item assignment under that lock. Feedback revisions
and finalization therefore serialize. A unique evidence batch key prevents duplicate
evidence. Repeated finalization returns documented 409. Evidence insertion, batch
transition and audit insertion share one transaction. Any failure rolls back all.

Final evidence contains protocol/model versions, seed and selection manifest,
selected snapshots and fingerprints, original scoring results, published inputs
and provenance, latest feedback IDs/revisions/reviewer IDs, metrics, finalizer,
finalization time and limitations. Published-source staleness is observed at
finalization while original score values remain unchanged. Score detail also
uses the existing full scoring fingerprint staleness check.

Canonical bytes are **UTF-8 of the stored PostgreSQL JSONB textual representation**,
without a trailing newline. Item arrays are ordered by item UUID; object ordering
and number rendering use JSONB serialization. The explicit finalization timestamp
is UTC with six fractional digits; stored original timestamps are preserved.
`canonical_manifest` supplies the exact text so cross-language clients do not
need to imitate JSONB formatting. SHA-256 is computed inside the transaction and
constrained to match the stored text and parsed manifest.

To verify an exported evidence response:

```python
import hashlib
assert hashlib.sha256(evidence['canonical_manifest'].encode('utf-8')).hexdigest() == evidence['manifest_sha256']
```

Do not parse and reserialize the manifest before hashing. No photographs, reports,
AI confidence, signed photo URLs or credentials are fetched by review operations.
Only review tables and audit metadata may be written.

## Setup, API and operator checks

Apply migration 015 after 014. The backend needs its existing server-only
SUPABASE_WORKER_KEY for writes. All review tables have RLS and no ordinary client
or service-role DML grants; service writes use the constrained RPC only.
Batch creation is limited to once per actor per three seconds; feedback and
finalization to once per actor per second. State locks and audits accompany writes.
No worker, public release or deployment setting is changed.

Routes: `/scoring-reviews`, `/scoring-reviews/[id]`, and
`/scoring-reviews/items/[id]`. Creation is on the dashboard; finalized evidence is
on batch detail. These reuse the existing protected administrator routing.

1. Save an internal score snapshot through the scoring screen.
2. Open Scoring quality reviews, enter title and seed, and create a batch.
3. Inspect sample coverage, assign reviewers, then Start review.
4. Review original score/coverage, explanations and stale warnings; submit feedback.
5. Refresh after a conflict and inspect the latest revision before resubmitting.
6. Resolve blocking judgments using new feedback revisions. Finalize with confirmation.
7. Verify the digest and read-only evidence. Create another batch to compare metrics.

[Day 20 validation report](../acceptance/DAY20_SCORING_REVIEW_VALIDATION.md)
