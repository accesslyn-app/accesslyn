# Day 14 verification assessment

Verification is an administrator-only, advisory comparison of a report's
structured claims, existing AI photo findings, and the published observations
for the same facility and feature. Moderation, publication, and ratings use
their separate workflows. Every assessment requires human review.

## Test the workflow

1. Apply migration `011_verification_assessments.sql` and run the Day 14 SQL
   fixture in `database/tests/day14_verification.sql`.
2. Set `SUPABASE_WORKER_KEY` in the backend's untracked environment and
   restart FastAPI. The existing Day 13 server credential also works here.
   Assessment creation is independent of `AI_EVIDENCE_ENABLED`. Keep the key
   out of Expo, Git, and the teammate handoff.
3. On web or Android, sign in as an admin, open **Review reports**, select a
   report, and choose **Run assessment**. Check the reported and published
   values, reason codes, and rule versions.
4. Run it again without changing evidence. It should reuse the saved result.
   If a new completed photo analysis or published observation becomes
   available, reopen history to see the stale label and run a fresh assessment.

## Evidence and persistence

The evidence RPC takes one database snapshot. It chooses the latest completed
analysis per attached photo, ordered by completion time and job ID. It includes
only fields explicitly published for the verified facility. Private image
bytes, signed URLs, credentials, reporter details, and free-form report text
are excluded from the snapshot. Mock findings are labeled and do not
corroborate an observation. The assessment never triggers photo analysis.

The comparison uses exact values in the canonical measurement units. Published
differences are flagged for review. Demonstration thresholds remain advisory,
and the Day 12 evaluator receives reported measurements as provisional inputs.
A result with no detected contradiction is not a verification decision.

The engine fingerprints the evidence, ontology, rule catalog, and engine
version. PostgreSQL serializes saves for the same report and fingerprint.
The default request reuses unchanged evidence. Completed assessments are
immutable to application clients and cascade when their report is deleted.
The audit entry contains the actor, outcome, and whether a result was reused.

## API

- `POST /api/v1/admin/reports/{report_id}/verification-assessments` accepts
  `{"reuse_if_unchanged":true}` and returns `201` for a new assessment or
  `200` for a reused assessment.
- `GET /api/v1/admin/reports/{report_id}/verification-assessments` returns
  newest-first history with `limit` and `offset`, current staleness, and
  whether the server is configured to create assessments.
- `GET /api/v1/admin/verification-assessments/{assessment_id}` returns
  the saved snapshot, result, and current staleness.
