# Accesslyn development handoff

Accesslyn helps people find medical facilities and learn about accessibility
in Yerevan. The app uses Expo and React Native for web and Android, FastAPI for
the API, and Supabase Auth and PostgreSQL/PostGIS for accounts and location data.

## Project layout

- `mobile/` contains Expo Router screens, authentication, and web and native maps.
- `backend/` contains the FastAPI app, authorization, and backend tests.
- `database/` contains ordered migrations, sourced facility seeds, and SQL tests.
- `docs/` contains API, deployment, data provenance, and daily handoff documents.

Expo signs users in through Supabase and sends the current access token to
FastAPI. FastAPI verifies the token with Supabase and queries the database under
the caller's role. Existing row-level security (RLS) protects records.

## Days 1–21

| Day | Completed implementation | GitHub |
| --- | --- | --- |
| 1 | Repository, Expo starter, backend and database folders | `main`, `ef62e0f` |
| 2 | PostGIS, eight core tables, roles, audit triggers, RLS, and private report-image storage | `main`, `2d382e1` |
| 3 | Registration, confirmation, sign-in, recovery, persistent sessions, protected routes | [PR #1](https://github.com/accesslyn-app/accesslyn/pull/1), merged to `main` as `5607cbe` |
| 4 | Community and admin workspaces, nine screens, profiles, and sign-out | [PR #2](https://github.com/accesslyn-app/accesslyn/pull/2), merged to `main` as `7b4e0e3` |
| 5 | FastAPI health, identity, profile, and admin API; authenticated Expo requests | [PR #3](https://github.com/accesslyn-app/accesslyn/pull/3), merged to `main` as `a8766dd` |
| 6 | Interactive Yerevan maps on web and Android with starter demo pins | [PR #4](https://github.com/accesslyn-app/accesslyn/pull/4), merged to `main` as `9ba1c48` |
| 7 | Real PostGIS pins, radius and viewport searches, GeoJSON, and five sourced facility records | [PR #5](https://github.com/accesslyn-app/accesslyn/pull/5), merged to `main` as `f46534e` |
| 8 | Facility directory and detail screens, read-only accessibility features and measurements | `day8/facility-details` targets `main`. [PR #6](https://github.com/accesslyn-app/accesslyn/pull/6), merged as `d4a7a09` |
| 9 | Accessibility report submission, private optional photos, and My Reports | `day9/accessibility-reports` targets `main`. [PR #7](https://github.com/accesslyn-app/accesslyn/pull/7), merged as `b0f636d` |
| 10 | Admin counts, report queue, private evidence, review decisions, and audit records | `day10/admin-review` targets `main`. [PR #8](https://github.com/accesslyn-app/accesslyn/pull/8), merged as `2119b68` |
| 11 | Controlled publication queue, field preview, publication/dismissal, and history | `day11/accessibility-publication` targets `main`. [PR #9](https://github.com/accesslyn-app/accesslyn/pull/9), merged as `9e2562d` |
| 12 | RDF/OWL vocabulary, versioned rules, read-only evaluation, and administrator inspection | [PR #10](https://github.com/accesslyn-app/accesslyn/pull/10), merged as `fa3dec7` |
| 13 | Private photo analysis queue, local mock provider, and advisory admin results | [PR #11](https://github.com/accesslyn-app/accesslyn/pull/11), merged as `be068c3` |
| 14 | Advisory verification assessments, immutable history, and admin review panel | [PR #12](https://github.com/accesslyn-app/accesslyn/pull/12), merged as `f396319` |
| 15 | Dry-run verification worker, durable queue, and admin monitoring | [PR #13](https://github.com/accesslyn-app/accesslyn/pull/13), merged as `7557c6f` |
| 16 | Worker health, execution history, fenced completion, and linked dead-letter recovery | [PR #14](https://github.com/accesslyn-app/accesslyn/pull/14), merged as `67544a0` |
| 17 | Owner-reported regression acceptance, recorded with Day 18 | No separate PR |
| 18 | Versioned internal demonstration scoring, coverage, snapshots and history | [PR #15](https://github.com/accesslyn-app/accesslyn/pull/15), merged as `596563b` |

## Day 21 controlled remediation tracking

- Based on Day 20 PR #17 (`05c7102`); branch `feature/day21-remediation-tracking`.
  Day 20 owner acceptance remains pending and is not inferred from the merge.
- Migration 016 applied: five RLS-protected remediation tables, exact frozen-source
  linkage, unique cases, versioned lifecycle, metadata evidence, append-only attempts,
  independent validation and audited transitions. Scoring demo-1.0.0 unchanged.
- Admin API `/api/v1/admin/remediations`; Expo `/remediations` and `/remediations/[id]`.
  Links from finalized review items prefill source feedback/code.
- Passed 179 backend and 71 app tests, Ruff, TypeScript, Expo lint, web/Android exports,
  and live Day 2/9/11/13/14/15/16/19/21 rollback checks (Day 21 includes Day 20).
- API concurrency uses a serialized mock; no live multi-session DB load test.
  Evidence hashes cover metadata. Owner platform testing pending; independent
  closure requires a different authorized administrator. Deployment/public scoring deferred.
- README, API/database/security docs, [protocol](remediation/REMEDIATION_PROTOCOL.md)
  and [acceptance report](acceptance/DAY21_REMEDIATION_ACCEPTANCE.md) updated.
- [PR #18](https://github.com/accesslyn-app/accesslyn/pull/18) merged to main
  as `08fd043`. Tested local implementation `0219310` matches GitHub source
  tree at `c8a6433`.

## Day 20 controlled scoring-quality review

- Branch `feature/day20-scoring-quality-review`, based on Day 19 PR #16.
- Migration 015 applied: four RLS-protected review tables, deterministic sample
  references, assignments, append-only feedback, metrics and atomic frozen evidence.
- API namespace `/api/v1/admin/scoring-reviews`; Expo routes `/scoring-reviews`,
  `/scoring-reviews/[id]` and `/scoring-reviews/items/[id]`. Creation and evidence
  are embedded in dashboard/batch pages. Creator manages lifecycle; assigned
  administrator submits feedback. No new role or scoring/public-data mutation.
- Passed 162 backend tests, 62 app tests, Ruff, TypeScript, Expo lint, web/Android
  exports and live Day 2/9/11/13/14/15/16/19/20 rollback regressions.
- Concurrent API test uses a serialized mock; live database contention load testing
  was not run. Day 20 owner platform testing pending. Deployment/public scoring deferred.
- [Protocol](scoring/SCORING_REVIEW_PROTOCOL.md) and [validation report](acceptance/DAY20_SCORING_REVIEW_VALIDATION.md).
- [PR #17](https://github.com/accesslyn-app/accesslyn/pull/17) merged to main
  as `05c7102`. Tested local implementation `1bc2954` matches GitHub source
  tree at `7c97a00`.

## Day 19 validation and explainability

The owner reported “everything is fine” after Day 19. This records owner acceptance
without inferring a separate physical Android or independent full E2E result.

- Based on Day 18 PR #15; branch `feature/day19-scoring-validation`.
- Model demo-1.0.0 remains ramp/entrance only, equal weights and 80% threshold.
  Added read-only preview/detail explanations and Expo Why this score? panel.
  No migration; immutable historical results and fingerprints stay unchanged.
- Passed 148 backend tests, 53 app tests, Ruff, TypeScript, Expo lint, web and
  Android exports, and live Day 2/9/11/13/14/15/16/19 rollback database checks.
- Concurrent API contract uses a serialized mock upstream; a multi-session live
  database load test was not run. Physical Android and signed-in browser owner
  testing remain pending. Day 17 is owner-reported, not independent full E2E proof.
- README, model/API/security documentation and [validation report](acceptance/DAY19_SCORING_VALIDATION.md)
  updated. Secrets remain local; deployment deferred.
- [PR #16](https://github.com/accesslyn-app/accesslyn/pull/16) merged to main
  as `aa2054a`. Tested implementation commit: local `4cce490`, matching GitHub
  source tree at `47b6fc2`.

## Days 17 and 18 verification

- The owner reported the Day 17 manual checklist worked. This is owner-reported
  acceptance, not independent Android E2E proof. There is no separate Day 17 PR.
- Day 18 implements the administrator-only scoring prototype, model demo-1.0.0:
  equal weights for published ramp and entrance categories, mandatory rule
  aggregation, separate coverage, immutable history, provenance and stale checks.
- Migration 014 is applied. Live scoring and Day 11 publication/privacy rollback
  fixtures passed. Synthetic rows were rolled back.
- Passed 127 backend tests, 51 app tests, Ruff, TypeScript, Expo lint, and
  web and Android exports.
- Day 18 owner web/Android testing is pending. Deployment remains deferred.
- [Model, API, setup and test instructions](scoring/SCORING_MODEL.md).

## Day 16 verification

- Based on Day 15 PR #13. Migration 013 applied to Accesslyn Supabase.
  The Day 16 rollback fixture passed for scoped heartbeat writes, recovery
  linkage, worker and token fencing, and source-data isolation.
- Passed 108 backend and 48 app tests, Ruff, TypeScript, Expo lint, and web
  and Android exports. The live scoped PostgreSQL login accepted a heartbeat
  and graceful stop and rejected updates after the instance stopped.
- The owner confirmed the Day 16 web preview worked. Android acceptance was
  not separately reported. Day 14 and 15 owner acceptance remains pending.
  [Worker setup and operations](verification-worker.md)

## Day 15 verification

- Started from Day 14 PR #12. Migration 012 is live in Accesslyn Supabase.
  Day 14 and Day 15 rollback fixtures passed after migration 012.
- Passed 102 backend tests, 48 app tests, Ruff, TypeScript, Expo lint,
  and web and Android bundle exports.
- The separate worker requires a scoped PostgreSQL login. Live worker and
  owner acceptance are pending. [Worker setup and testing](verification-worker.md)

## Day 14 verification

- Migration 011 applied to Accesslyn Supabase. The rollback fixture passed
  for role boundaries, published-field selection, idempotency, and source
  data isolation.
- Passed 95 backend tests, 48 app tests, Ruff, TypeScript, Expo lint, and
  web and Android bundle exports.
- New assessments use the backend-only Supabase key. Web and Android owner
  acceptance are pending. [Setup and verification guide](verification.md)

## Day 13 verification

- Branch `feature/day13-ai-evidence-analysis` started from Day 12 PR #10.
  Migration 010 and the rollback regression passed on Accesslyn Supabase.
- Passed 89 backend tests, 47 app tests, Ruff, TypeScript, Expo lint, and web
  and Android bundle exports.
- The mock provider is `accesslyn-mock` version 1 with contract
  `evidence-v1`. Enable the worker with a server-side Supabase secret.
  External inference is disabled pending consent and privacy review.
- Open a report with an attached photo in the administrator **Review reports**
  screen to request and inspect analysis. The owner reported that the Day 13
  preview was working. Android acceptance was not separately reported. [Setup, privacy, and testing](ai.md)

## Day 12 verification

- Passed 70 backend tests and 45 app tests, including rule boundaries, missing
  inputs, published-field filtering, and administrator access. Ruff, TypeScript,
  Expo lint, and web and Android exports passed.
- No database migration is required. Administrator web and Android acceptance
  are pending. [Ontology and evaluation guide](ontology.md)

## Day 11 verification

- Passed 51 backend tests, 42 app tests, Ruff, TypeScript, Expo lint, and web
  and Android bundle exports.
- Applied migration 009. Live SQL tests passed for selected-field publication,
  stale preview rejection, duplicate decisions, dismissal, private audit
  metadata, and atomic rollback. Earlier database security checks passed.
- Live publication was exercised with rolled-back fixtures. The owner reported
  that Day 11 was working. [Publication guide](publication.md)

## Day 10 verification

- Passed 48 backend tests and 40 app tests, Ruff, TypeScript, Expo lint, and
  web and Android bundle exports.
- Applied migration 008. Live rollback fixtures verified both decisions,
  repeat-decision conflicts, admin-only notes, and audit-failure rollback.
  Day 2, 7, 8, and 9 database regression checks passed.
- The web community session rejected a direct admin review URL and still
  loaded facility pins. Admin decision and photo flows were exercised with
  automated fixtures. Owner admin and Android acceptance are pending.
  [Day 10 moderation and testing guide](moderation.md)

## Day 9 verification

- Passed 44 backend tests and 37 app tests, Ruff, TypeScript, Expo lint, and web
  and Android bundle exports.
- Verified the report form, required observation validation, and private empty
  history on the signed-in web preview. Day 8 owner acceptance passed.
- Applied migration 007 and reran the live database checks. The bucket is
  private and its limit is 5 MiB. Automated upload checks used mock Storage.
- Owner submission, live photo upload, and Android picker checks are pending.
  [Day 9 reporting and acceptance guide](reporting.md)

## Day 8 verification

- Passed 34 backend tests, 35 app tests, Ruff, TypeScript, and Expo lint.
- Exported web and Android bundles.
- Verified signed-in web navigation from a map pin and the Facilities directory,
  Back to Map, detail refresh, real facility information, and the unknown-data state.
- Passed live Day 2, Day 7, and Day 8 database checks. Test fixtures rolled back.
- Existing facilities have sourced location records. Accessibility measurements
  were exercised with synthetic fixtures only.
- The owner confirmed Day 8 worked. Android device checks and native email
  callbacks are tracked separately. The owner previously confirmed the Day 5 profile and Day 7 map.

## Database and API

The original eight core tables are `profiles`, `facilities`, `accessibility_features`,
`accessibility_reports`, `report_images`, `ai_verifications`,
`accessibility_ratings`, and `audit_logs`. The shared Supabase project has
migrations 001–019 applied, including advisory verification, worker operations,
and internal score snapshots. Day 8 added no migration. Day 9 added nullable report
availability and a private photo size limit. Day 10 adds database-backed
moderation decisions and keeps review notes in admin-only audit entries. Day 11
adds per-field publication metadata and private publication provenance. Public facility discovery
uses published locations and preserves existing RLS. [Database guide](database.md)

The API exposes health, signed-in identity and profile, admin status, facility
list and GeoJSON, facility detail, accessibility features, and report submission,
history, details, and private photos. Day 10 adds admin counts, queue,
review details, signed evidence, and a decision endpoint. Day 11 adds
publication candidates, preview, publish, dismiss, and history. Day 12 adds
the ontology catalog and administrator-only facility evaluation.
Development documentation is available at `/docs` when enabled. [API inventory](api.md)

Community routes include `/home`, `/map`, `/facilities`, `/facilities/[id]`,
`/facilities/[id]/report`, `/reports`, `/reports/[id]`, and `/profile`. Admin routes include `/dashboard`,
`/review-reports`, `/review-reports/[id]`, `/manage-facilities`, and `/admin-profile`, `/publication-queue`, `/publication-queue/[id]`, and
`/publication-history`, `/ontology-evaluations`, and
`/ontology-evaluations/[id]`. Sign-in,
registration, recovery, and email callbacks use their separate routes.

## Local setup and security

1. Pull `main`. In `backend/`, create a Python virtual environment, install
   `requirements.txt`, and copy `.env.example` to `.env`. Set `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, and the browser's `CORS_ALLOWED_ORIGINS` as needed.
2. Start FastAPI from `backend/` with
   `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload`.
3. In `mobile/`, run `npm ci` and copy `.env.example` to `.env`. Set
   `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and
   `EXPO_PUBLIC_API_URL`. Run `npx expo start --web --port 8082`.
4. For Android, follow the [LAN and map provider setup](deployment.md).
   The localhost preview is for development. The Day 30 release requires a
   hosted HTTPS frontend and FastAPI service.

Keep private keys, passwords, access tokens, and local environment files out of
Git and team handoffs. Use publishable keys in the app. Administrator access
comes from the database profile and should be granted by an authorized maintainer.

## Next day

Day 23: confirm cross-workflow consistency checks, reproducible acceptance scenarios and consolidated demonstration-readiness report in Project.

## Day 22 analytics and readiness

Migration 017 applied. New admin routes /remediation-analytics and /internal-readiness
are protected by the existing admin guard. API supports analytics, age-filtered queue,
explicit threshold recording, acknowledgments, read-only readiness preview and immutable
snapshot creation/history/detail. See escalation/readiness policies and Day 22 acceptance.
211 backend and 75 app tests pass, TypeScript/lint/Ruff and web/Android exports pass;
live Day 20–22 rollback fixture passes. No new secrets; backend/mobile .env remain ignored.
Day 21 owner acceptance confirmed in chat 2026-11-09. Day 20 and Day 22 acceptance pending.
No deployment/public scoring. Process-local throttling and 20000 source-row cap are demo
limits. Live multi-session contention and physical Android Day 22 checks not claimed.

Day 22 delivery: [PR #19](https://github.com/accesslyn-app/accesslyn/pull/19)
merged as fe2a9238abee75c5ae8ce971501c8e6fd475053a. Local feature a76c8ca matches
remote 38b48c1 source tree. Follow-up explicitly imports Jest globals in the new
component test; final TypeScript check passes after that correction. Original
feature merge preceded collecting that delayed check result; corrected in follow-up.

## Interface refresh after Day 22

Shared auth/workspace surfaces, button hierarchy, compact selected filters, 44–52px
minimum controls, focus/hover/loading feedback, input spacing and tab layout refreshed.
Button press/content/stack transitions respect reduced motion. See INTERFACE_DESIGN.md.
No backend schema, permissions or scoring behavior changed; private .env stays local.

Interface verification: npm run typecheck and npm run lint passed; all 75 app tests
passed. Expo web/Android export completed. Browser login/registration reviewed at
phone width; signed-in and physical Android visual acceptance remain owner checks.
Preview: http://localhost:8092 with API on 8014; services must remain running.

## Day 23 facility management

Owner scheduled the existing Manage Facilities placeholder for Day 23. Implemented
admin directory list/filter/pages, create/edit form, coordinate inputs, review and
explicit public-change confirmation. Pending/rejected hidden, verified directory
visible. Versioned updates prevent stale overwrite; UUID create retries deduplicate.
Migration 018 applied. No fabricated accessibility/score records or real test facility
retained. See FACILITY_MANAGEMENT.md; owner platform acceptance remains pending.
The previously proposed cross-workflow readiness scope was deferred, not completed.

Day 23 verification: 232 backend and 78 app tests passed; TypeScript, Expo lint,
Ruff and web/Android exports passed. Live Day 23 rollback fixture passed. New preview
http://localhost:8093 uses API 8015 to avoid stale listeners. Owner testing pending.

Day 23 delivery: [PR #21](https://github.com/accesslyn-app/accesslyn/pull/21)
merged as 2c3626d08663f1696daa2b39177c8556dfc7f23d. Tested local d34edbf
matches remote c51d4e8. Owner acceptance pending. Preview and API health returned 200.

Day 23 owner acceptance confirmed in chat on 2026-11-09.

## Day 24 facility data quality

Retrieved Day 24 scope from Project after Day 23 owner acceptance. Migration 019
adds quality runs/findings/append-only events, admin RLS and server-only action RPC.
Version facility-quality-1.0.0 evaluates at most 200 directory records with documented
metadata and duplicate heuristics. Preview/record, filtered findings, duplicate
comparison, acknowledgment/dismissal and explicit re-evaluation preserve facility data.
Exact editor deep links use Day 23 version/confirmation workflow. No merge/deletion.
See facilities/FACILITY_DATA_QUALITY_POLICY.md and Day 24 acceptance for details.
Day 20/22 acceptance remains unconfirmed; Day 21/23 confirmed. Day 24 owner testing pending.
Day 25 direction from Project: controlled reconciliation follow-up and evidence-backed
correction history; actual merging/retirement requires separately approved design.

Day 24 app verification: 84 app tests, TypeScript and lint passed; web/Android exports
passed; live rollback quality lifecycle/security checks passed. Owner testing pending.

Day 24 backend total: 263 passed. Stale facility acknowledgments/dismissals require re-evaluation.

Day 24 preview: http://localhost:8094, API 8016, both returned 200. Final web/Android export and guarded-decision regression rerun passed.

Day 24 delivery: [PR #22](https://github.com/accesslyn-app/accesslyn/pull/22)
merged as acca9e604cccea88c1f6f758990cb2dd8fb4b157. Tested local 4b1d816
matches remote 0302ba6 source tree. Owner acceptance remains pending.

## Original Day 23 catch-up

Admin integration acceptance adds read-only cross-workflow checks, versioned synthetic scenarios and immutable consolidated demonstration reports. Migration 020 follows 019. See acceptance/ORIGINAL_DAY23_CATCHUP_ACCEPTANCE.md for actual outcomes and remaining verification.

## Day 25 — Facility reconciliation

The admin workspace supports quality-finding investigations, evidence-backed
revisions, independent review, confirmed application, and post-change verification.
Apply migration 021 after 020 on a fresh database. Use two existing administrator
accounts for a complete walkthrough and start from **Facility data quality → Review
quality finding → Open reconciliation case**. For development testing, use a
synthetic finding in a disposable database. The
[protocol](facilities/RECONCILIATION_PROTOCOL.md) explains the workflow, and the
[acceptance record](acceptance/DAY25_RECONCILIATION_ACCEPTANCE.md) records the checks.

## Day 26 — Reconciliation analytics and readiness

Apply migration 022 after 021. Open **Facility reconciliation → Reconciliation
analytics** to review counts, age and consistency, then open escalation history
to evaluate and acknowledge overdue cases. In **Demonstration readiness**,
review the blockers, save a report, and reopen it from history. See the
[policy](reconciliation/RECONCILIATION_ANALYTICS_POLICY.md) and
[acceptance record](acceptance/DAY26_RECONCILIATION_READINESS_ACCEPTANCE.md).

## Day 27 — Demonstration rehearsal and reliability

Run the [rehearsal script](demo/END_TO_END_DEMONSTRATION_SCRIPT.md) with a
disposable Postgres/PostGIS cluster or a dedicated synthetic app environment.
The [acceptance record](acceptance/DAY27_REHEARSAL_ACCEPTANCE.md) tracks owner
gaps. The [performance record](performance/DAY27_PERFORMANCE_RELIABILITY.md)
separates local statement, mock-backed API and computation timings.

## Day 28 — Owner walkthrough and deployment planning

Use the [university demonstration guide](demo/FINAL_UNIVERSITY_DEMONSTRATION_GUIDE.md)
and record each owner decision in the
[walkthrough register](acceptance/DAY28_OWNER_WALKTHROUGH_ACCEPTANCE.md).
Future deployment requirements are in the
[deployment assessment](deployment/DEPLOYMENT_READINESS_ASSESSMENT.md).

## Day 29 exam package

The [setup guide](exam/EXAM_SETUP_AND_REPRODUCIBILITY.md) documents a clean
install and startup. The [exam script](exam/UNIVERSITY_EXAM_DEMO_SCRIPT.md)
includes architecture, database relationships and a 15-minute presentation.
Build and verify the supporting evidence archive with
`scripts/exam/package.py`. The
[internal candidate decision](acceptance/DAY29_RELEASE_CANDIDATE_DECISION.md)
keeps owner walkthroughs pending. Use `docs/exam/backup.html` offline.
