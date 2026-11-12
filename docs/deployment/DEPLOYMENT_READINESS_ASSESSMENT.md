# Controlled deployment-readiness assessment

**Decision pending.** Owner walkthroughs, a hosted staging rehearsal, and
explicit deployment authorization are required before a public release.
Migration 022 is the current baseline. Day 28 uses read-only checks of the
existing project and introduces no database changes.

## Hosting and build

One option is a Render static site for the Expo web export and a separate
Render Python web service for FastAPI. Another is an equivalent static HTTPS
host with SPA rewrites and a Python-capable HTTPS service. Select accounts
and environments only when deployment is authorized.

- Build web from the reviewed commit with `npm ci` and `npx expo export --platform web`
  in `mobile`. Publish `mobile/dist` and rewrite application routes to
  `index.html`. Verify direct navigation to the map and Auth callback.
- Install backend requirements from `backend/requirements.txt`. Start Uvicorn
  with `uvicorn app.main:app --host 0.0.0.0 --port "$PORT"` from `backend`.
  Configure a health probe at `/health`. Verify auth and admin API behavior
  separately from the process health check.
- Test Android Expo Go separately from a signed binary. If a signed Android
  build is needed, restrict the map key to the package and signing identity.

[Render FastAPI](https://render.com/docs/deploy-fastapi) · [Render rewrites](https://render.com/docs/redirects-rewrites)

## Configuration and secrets

| Location | Settings |
| --- | --- |
| Web and Android build | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| Backend runtime | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_ISSUER` if overriding the default, `SUPABASE_JWT_AUDIENCE`, exact `CORS_ALLOWED_ORIGINS` |
| Optional backend-only credentials | `SUPABASE_WORKER_KEY`, scoped `VERIFICATION_WORKER_DSN` |
| Optional worker flags | `VERIFICATION_WORKER_ENABLED`, `VERIFICATION_HEARTBEAT_SECONDS`, `VERIFICATION_STALE_SECONDS`, `VERIFICATION_OFFLINE_SECONDS`, `VERIFICATION_TIMEOUT_SECONDS` |
| Environment gates | `API_DOCS_ENABLED=false`, `INTEGRATION_ACCEPTANCE_ENABLED=false`, explicit `AI_EVIDENCE_ENABLED` and `ACCESSIBILITY_SCORING_ENABLED` decisions |
| Signed Android build | Restricted `GOOGLE_MAPS_API_KEY`, held in the build environment |

Use hosting secrets for backend credentials. Keep `.env` files, secret keys,
database credentials and user tokens out of Git and client builds. Use exact
HTTPS CORS origins. Set the future Auth Site URL and explicitly allowlist
the HTTPS `/auth/callback` confirmation/recovery URLs and the approved
native scheme. Verify callback, session restoration and logout in staging.
The future hosted URL and email delivery have yet to be verified.
[Supabase Auth redirects](https://supabase.com/docs/guides/auth/redirect-urls)

## Database, Storage and rollback

- Build a separate staging environment from migrations 001–022. On an existing
  project, inventory actual schema and migration history before applying any
  missing migration. Validate PostGIS, admin and community RLS, the private
  report-image bucket and its size limit, and revoked direct facility DML.
- Before a future change, capture a database backup and separate private
  Storage object backup. Restore both to isolated staging and test
  Auth, reference integrity, report image access and evidence hashes.
  Confirm backup retention and restore permissions for the selected plan.
- Pin the previous known-good frontend and backend artifacts and configuration.
  Roll back application versions together if compatibility requires it. Keep
  additive migrations in place where compatible. For an incompatible data
  change, stop writes, decide on a restore point with the owner, and restore
  database and object backups in isolation before any cutover. Document the
  data-loss window and verify prior evidence before resuming service.

[Supabase backups](https://supabase.com/docs/guides/platform/backups)

## Monitoring and release gates

Collect API status rates, latency, Auth callback failures, worker heartbeat
and database capacity. Avoid logging tokens, signed image URLs and report
content. Establish an owner, alert threshold, rollback trigger and test
contact before hosting. Day 27 measured local SQL and mock-backed API
performance. Hosted login, network, load and recovery remain unverified.

Before a release decision, complete W01–W15, resolve any P0/P1 defect, prove
hosted callbacks and deep links, verify private image access and backup
restore, and obtain explicit deployment approval. Public scoring remains
disabled and outside this decision.
