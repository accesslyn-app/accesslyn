# Free public hosting on Vercel

## Live services

- Website: https://accesslyn.vercel.app
- API health: https://accesslyn-api.vercel.app/health
- API project: https://vercel.com/accesslyn/accesslyn-api
- Website project: https://vercel.com/accesslyn/accesslyn

Both production projects were deployed from GitHub `main` on November 22, 2026,
using Vercel Hobby. HTTPS, direct SPA routes, API health, unauthenticated
access rejection, and exact-origin CORS were checked.

Production sign-in was then checked in the public website. The administrator
dashboard loaded five facility records; the map loaded its markers, the facility
directory listed all five locations, and My Reports correctly showed an empty
list. The on-demand runner connected through its scoped database login, recorded
a fresh heartbeat, and returned "No queued job is ready to process." No report
was created or published for this check, and processing a non-empty queue was
not exercised.

Supabase's Site URL is `https://accesslyn.vercel.app`. Its exact welcome,
recovery, and plain `/auth/callback` production redirects were saved and verified
after reload; the four existing mobile and localhost redirects remain. New
confirmation and recovery email delivery was not exercised during this smoke
check. Repeat those email flows with an authorized account whenever SMTP or
production redirect settings change.


Deploy two Vercel Hobby projects from `accesslyn-app/accesslyn`, branch `main`.
Do not select a Pro trial or add paid compute. Supabase remains the existing
backend datastore; no database migration is performed by deployment.

| Project | Root | Preset | Configuration |
| --- | --- | --- | --- |
| API | `backend` | FastAPI | `backend/vercel.json`, Python 3.14 |
| Website | `mobile` | Other | `mobile/vercel.json`, Node 22, Expo static export |

## Production settings

On the **API project only**, configure these production environment variables:

- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`: existing public project settings.
- `SUPABASE_WORKER_KEY`: existing private server key, marked sensitive.
- `VERIFICATION_WORKER_DSN`: scoped worker login with TLS, marked sensitive.
- `VERIFICATION_EXECUTION_MODE=on_demand`.
- `API_DOCS_ENABLED=false`, `INTEGRATION_ACCEPTANCE_ENABLED=false`, and
  `AI_EVIDENCE_ENABLED=false`.
- `CORS_ALLOWED_ORIGINS`: the exact allocated HTTPS website origin. Update this
  after creating the website if the allocated URL differs from the expected one.

On the **website project only**, configure:

- `EXPO_PUBLIC_API_URL`: the API's actual HTTPS production origin.
- `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

Do not copy server secrets into the website, GitHub, preview builds, or public
variables. Both projects ignore local `.env` files during upload. The website's
build helper also disables local dotenv loading and rejects local HTTP endpoints
and secret keys. Rebuild the website after changing any public environment value.
Preview environments should use separate test configuration, not production
server secrets. Publish only a production deployment using the verified settings.

## Free worker adaptation

Vercel functions do not host the existing infinite polling process. In on-demand
mode, **Admin → Verification automation → Run next verification job** claims at
most one queued job, evaluates it, and settles the claim before returning. The
same PostgreSQL claims, leases, scoped login, stale-evidence validation, and audit
history remain in use. Run again for the next job. No processing continues after
the response, and a daily or continuous scheduler is not configured.

This operation requires an authenticated administrator; ordinary users cannot
run it. Moderation and publication still require separate decisions. The UI
shows on-demand mode instead of claiming a continuous worker is offline. A paid
or independently hosted continuous worker can still use the original mode.

The API function permits 180 seconds; this action has a 150-second client timeout
while ordinary API calls retain the 12-second timeout. Photo selection and upload
are limited to 4 MB, below the free function request-body limit. Vercel Hobby's
monthly limits still apply; a free plan is not an uptime guarantee or unlimited
capacity. See https://vercel.com/docs/plans/hobby.

## Sign-in and verification

1. Confirm API `/health` returns `status: ok` and `/docs` is disabled.
2. Confirm the allocated website URL, then set the API's exact CORS origin.
3. In Supabase Authentication → URL Configuration, set Site URL to the website's
   production origin. Preserve existing mobile redirects and add exact URLs:

   - `https://<website-host>/auth/callback?next=welcome`
   - `https://<website-host>/auth/callback?next=recovery`
   - `https://<website-host>/auth/callback`

4. Open direct links to `/map` and `/reports` to verify SPA routing. Confirm
   facilities and profiles load from the public API, including from a phone
   disconnected from the computer's network.
5. Verify confirmation/recovery using an authorized account. Email delivery
   remains subject to the Supabase SMTP configuration and its sending limits.
6. Verify non-administrators cannot access administration or run verification.
   Use an authorized administrator to process a queued advisory job if available.
7. Record the verified live URL in the README. Future merges deploy from GitHub;
   database migrations and access-policy changes are separate operations.

Do not disable authentication inside the application. Production hosting must
serve the website publicly while the API continues to enforce user and role
access for private reports and administrator operations.
