# Accesslyn API

The default local base address is `http://localhost:8000`.

| Endpoint | Access | Example response |
| --- | --- | --- |
| `GET /health` | Public | `{"status":"ok","service":"accesslyn-api"}` |
| `GET /api/v1/health` | Public | `{"status":"ok","service":"accesslyn-api","version":"v1"}` |
| `GET /api/v1/auth/me` | Signed in | `{"id":"<uuid>","email":"user@example.invalid"}` |
| `GET /api/v1/users/me` | Signed in | `{"id":"<uuid>","full_name":"Example Name","role":"user"}` |
| `GET /api/v1/admin/status` | Administrator | `{"authorized":true,"role":"admin"}` |
| `GET /api/v1/facilities` | Signed in | `{"data":[...],"count":1,"limit":50,"offset":0}` |
| `GET /api/v1/facilities/geojson` | Signed in | `{"type":"FeatureCollection","features":[...]}` |
| `GET /api/v1/facilities/{id}` | Signed in | Published facility details |
| `GET /api/v1/facilities/{id}/accessibility-features` | Signed in | Recorded features and public measurements |
| `POST /api/v1/facilities/{id}/reports` | Signed in | Create pending accessibility report |
| `GET /api/v1/reports/me` | Signed in | Own report history |
| `GET /api/v1/reports/{id}` | Owner or authorized reviewer | Private report details |
| `PUT /api/v1/reports/{id}/images/{slot}` | Pending report owner | Attach a private photo |
| `GET /api/v1/reports/{id}/images` | Owner or authorized reviewer | Short-lived photo links |
| `GET /api/v1/admin/dashboard/summary` | Administrator | Live moderation counts |
| `GET /api/v1/admin/reports` | Administrator | Paginated report queue |
| `GET /api/v1/admin/reports/{id}` | Administrator | Report details and review history |
| `GET /api/v1/admin/reports/{id}/images` | Administrator | Short-lived private evidence links |
| `POST /api/v1/admin/reports/{id}/decision` | Administrator | Decide a pending report |
| `GET /api/v1/admin/publication-candidates` | Administrator | Verified reports awaiting publication |
| `GET /api/v1/admin/reports/{id}/publication-preview` | Administrator | Current and proposed values |
| `POST /api/v1/admin/reports/{id}/publish` | Administrator | Publish selected fields |
| `POST /api/v1/admin/reports/{id}/dismiss-publication` | Administrator | Dismiss the candidate |
| `GET /api/v1/admin/publications` | Administrator | Publication history |
| `GET /docs`, `GET /openapi.json` | Development when enabled | Interactive API and schema |

Send a current Supabase access token as `Authorization: Bearer <access_token>`
for protected requests. Identity email may be null. Profile role is `user` or
`admin`, and the display name may be null. The profile ID is derived from the
authenticated session.

Errors use FastAPI's JSON shape, for example
`{"detail":"Administrator access required."}`.

- **401** for missing, invalid, or expired credentials
- **403** for an authenticated caller without administrator access
- **404** when the caller's profile is unavailable
- **503** when account services cannot be reached or return unexpected data

Health endpoints check the API process and do not require Supabase. Successful
protected responses include `Cache-Control: no-store`.

See [the facilities API](facilities-api.md) for filtering, radius and bounding-box searches, and GeoJSON.

See the [reporting guide](reporting.md) for request fields, private photos, and retry behavior.

See [admin moderation](moderation.md) for queue filters, decision inputs, and privacy.

See the [publication API](publication.md) for preview tokens and selected fields.

See the [ontology API](ontology.md#api) for vocabulary metadata, rule filtering, and administrator evaluation.

## Advisory evidence analysis

All three routes require an administrator session.

- `POST /api/v1/admin/reports/{report_id}/ai-analysis` accepts
  `{"image_ids":["<photo UUID>"]}` and returns `202` with the queued job ID.
  An unrelated photo returns `422`, an already-active photo returns `409`,
  and a disabled worker returns `503`.
- `GET /api/v1/admin/ai-analysis/{job_id}` returns status, timestamps, versions,
  validated findings, and a sanitized failure code when relevant.
- `GET /api/v1/admin/reports/{report_id}/ai-analyses?limit=20&offset=0`
  returns the report's analysis history, newest first, and whether new
  requests are enabled.

See the [evidence analysis guide](ai.md) for configuration and privacy.

See the [verification assessment API](verification.md#api) for administrator
creation, history, and detail routes.

## Verification automation

- `GET /api/v1/admin/verification-jobs` lists jobs with status and report
  filters and offset pagination.
- `GET /api/v1/admin/verification-jobs/{job_id}` shows execution details.
- `POST /api/v1/admin/verification-jobs/enqueue-batch` accepts a bounded
  `limit`, `offset`, and `dry_run: true` and returns `202`.
- `GET /api/v1/admin/verification-worker/status` reports counts and recent
  completions. [Setup and operation](verification-worker.md)

### Day 16 operations

- The verification worker status endpoint also reports health and heartbeat.
- `GET /api/v1/admin/verification-worker/metrics?window_hours=24` reports queue
  and windowed terminal metrics.
- `GET /api/v1/admin/verification-jobs/{job_id}/events` returns paginated audit
  history, newest first.
- `POST /api/v1/admin/verification-jobs/{job_id}/retry` accepts a recovery
  reason and creates one linked replacement for an eligible dead-letter job.


## Day 18 internal scoring

Migration 014 adds administrator-only immutable score snapshots and trusted-backend
save operations over explicitly published fields. See the [scoring model and API](scoring/SCORING_MODEL.md)
for permissions, formulas, configuration, and rollback checks.

## Day 19 explanation contract

Existing administrator scoring preview and saved-detail responses add an
`explanation` object (schema_version 1.0.0). It provides category applicability,
inclusion in the score/evaluated coverage/coverage denominator, numerator contribution,
reason code, rules, publication references and limitations. Detail derives this from
original immutable snapshot data. Existing result fields and scoring fingerprints
are preserved. No new endpoint or mutation is introduced. See
[model and reason codes](scoring/SCORING_MODEL.md#day-19-explanations).

## Day 20 scoring-quality reviews

All routes begin `/api/v1/admin/scoring-reviews` and require verified administrator
access. POST `/batches` selects existing scores using title, selection_seed,
target_sample_size (default 12, 1–20), protocol_version review-1.0.0,
scoring_model_version demo-1.0.0 and optional previous_batch_id. Returns 201.
GET `/batches?limit=20&offset=0`, `/batches/{id}`, `/batches/{id}/items`,
`/items/{id}`, `/batches/{id}/summary`, `/batches/{id}/evidence` read review data.
PATCH `/items/{id}/assignment` takes reviewer_id; POST `/items/{id}/feedback`
takes judgments, issue_codes, comment and expected_revision, returning 201.
POST `/batches/{id}/start`, `/finalize`, `/cancel` perform constrained transitions.
Finalization returns 200; repeated finalization and terminal mutations return 409.
Missing JWT 401, unauthorized role/assignment 403 (hidden item reads 404), missing
record 404, invalid input 422, throttled action 429, unavailable service 503.
The batch creator manages state; only the assigned reviewer submits feedback.
[Protocol, metrics and evidence hashing](scoring/SCORING_REVIEW_PROTOCOL.md).

## Day 21 controlled remediation

Base `/api/v1/admin/remediations`, administrator-only. GET base lists cases with
status/priority/severity/owner_id/source_batch_id/source_issue_code filters and
bounded limit/offset; POST base creates from source_feedback_id/source_issue_code,
title, description, severity and priority (201). GET `/metrics` is registered before
`/{id}`. GET `/{id}` includes frozen review source, evidence, attempts and validations;
GET `/{id}/events` provides paginated history. PATCH `/{id}/assignment` takes owner_id;
PATCH `/{id}/priority` takes priority and reason. POST `/{id}/start`, `/evidence`,
`/submit-resolution`, `/validate`, `/dismiss` perform controlled actions.
All mutations except creation require expected_version. Evidence insertion returns
201; other transitions return 200. Missing JWT 401, permission/self-validation 403,
unknown record 404, stale version/transition/duplicate source 409, invalid input
422. Resolution validation also requires exact resolution_version and reason.
[Protocol and evidence formats](remediation/REMEDIATION_PROTOCOL.md).

## Day 22 internal analytics and readiness

All paths below start /api/v1/admin, require validated admin JWT, and cannot publish scores.
GET /remediations/analytics returns global all-time metrics; GET /remediations/escalations
supports priority/status/owner_id/min_age_hours, limit 1–50 and offset 0–10000.
POST /remediations/escalations/evaluate records threshold crossings explicitly.
POST /remediations/escalations/{id}/acknowledge accepts {confirmed:true,reason}.
GET /readiness/preview never writes. POST /readiness/snapshots accepts only
{input_fingerprint}; stale preview/source returns 409, identical inputs reuse original.
GET /readiness/snapshots supports bounded pagination; GET /readiness/snapshots/{id}
returns manifest, canonical text, SHA256 and staleness. Unknown IDs 404; invalid input
422, missing JWT 401, nonadmin 403, throttle 429, unavailable source 503.

Day 23: GET/POST /api/v1/admin/facilities; GET/PUT /api/v1/admin/facilities/{uuid}.
Existing admin JWT required; filtered bounded pages, UUID create retry key,
expected_version updates, reason and explicit public-change confirmation.
See FACILITY_MANAGEMENT.md for request fields and visibility semantics.

## Day 24 facility-quality APIs

Admin JWT base /api/v1/admin/facility-quality:
POST /preview (read-only), POST /runs (input_fingerprint/request_id/confirmed);
GET /runs and /runs/{uuid}; GET /findings with status/severity; GET /duplicates;
GET /findings/{uuid} includes bounded events. POST /findings/{uuid}/acknowledge
or /dismiss requires expected_version/reason, dismissal confirmed=true.
POST /findings/{uuid}/reevaluate also requires fresh fingerprint/request_id/confirmation.
GET /metrics reports historical statuses and open/acknowledged severity counts.
Lists/run detail/events accept limit 1–50, offset 0–10000. 401/403 unauthorized,
404 unknown, 409 stale/reused request, 422 invalid, 429 throttled, 503 unavailable.
Preview returns bounded deterministic findings; no client result or actor is trusted.

Original Day 23 catch-up adds admin /api/v1/admin/integration-acceptance endpoints for scenarios, preview, consistency, runs and readiness-reports. Preview is read-only. Run execution requires the local synthetic runner flag and confirmation. Report saves recheck source fingerprints and preserve canonical hashes.

## Day 25 administrator facility reconciliation

Under `/api/v1/admin/facility-reconciliation`, `GET /cases` supports status,
priority, investigator, facility, and finding filters with bounded pagination.
`POST /cases` opens a case from the specified quality finding version.
`GET /cases/{id}` returns the case, source and current comparison records,
proposals, and evidence. `PATCH /cases/{id}/assignment` assigns an administrator.
Case POST endpoints `evidence`, `proposals`, `verify`, and `close-distinct` use the
current case version. `GET /cases/{id}/events` pages the immutable audit trail.
`GET /proposals/{id}` returns the exact revision and decision. The POST endpoints
`/proposals/{id}/decision` and `/proposals/{id}/apply` require the case version.
`GET /metrics` summarizes case counts by status and priority.

All routes require an administrator JWT. The proposal UUID identifies the apply
operation. Application requires confirmation and verified entries require public
directory confirmation. Stale case, finding, or facility versions return 409.

## Day 26 reconciliation analytics and readiness

The administrator `/api/v1/admin/facility-reconciliation` endpoints add
GET `/analytics`, `/aging`, `/escalations`, and `/consistency`.
Analytics, aging, and escalation history accept facility, current case
status, priority, investigator, creation window, finding type, and outcome
filters. POST `/escalations/evaluate` records overdue thresholds, and POST
`/escalations/{id}/acknowledge` records a reason.

Under `/api/v1/admin/demonstration-readiness`, GET `/preview` is read-only,
POST `/reports` saves the current preview by input fingerprint, and GET
`/reports` and `/reports/{id}` expose immutable report history. A stale
input returns 409 and saved details indicate current staleness.

## Day 31 account profiles

See [profile improvements](day31-profile-improvements.md) for owner-only profile
editing, private avatars, report counts, version conflicts, and membership dates.
