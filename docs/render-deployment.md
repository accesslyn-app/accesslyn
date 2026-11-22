# Public deployment on Render

The root `render.yaml` deploys the existing application without a local tunnel.
It creates a static Expo website, a Python API, and a separate verification
worker, all from `main` in the GitHub repository. Supabase remains the database,
authentication service, and private photo store.

## Hosting and cost

The API and worker each use Render's `0.5c-512mb` plan (512 MB, 0.5 CPU).
The current listed compute cost is $7/month each, approximately $14/month total,
before additional bandwidth/build usage, taxes, and any existing Supabase costs.
The static website has no compute charge. Review the actual Render checkout
before creating services. Free API hosting sleeps after inactivity and does not
meet the always-on requirement. Do not create a second database.

## Deployment

1. Sign in at https://dashboard.render.com and connect the GitHub account that
   owns `accesslyn-app/accesslyn`. Authorize access to this repository only.
2. Choose **New → Blueprint**, select that repository and `main`, and select the
   root `render.yaml`. Review the three services and their compute plans.
3. Supply the prompted values directly in Render's environment fields:

   | Service | Setting | Source |
   | --- | --- | --- |
   | API | `SUPABASE_URL` | Existing backend `.env` |
   | API | `SUPABASE_PUBLISHABLE_KEY` | Existing backend `.env`, public key |
   | API | `SUPABASE_WORKER_KEY` | Existing backend `.env`, private server key |
   | API | `CORS_ALLOWED_ORIGINS` | Exact HTTPS website origin; verify the allocated URL after creation |
   | Verification worker | `VERIFICATION_WORKER_DSN` | Existing scoped worker login's TLS connection string |

   Review the allocated website origin instead of assuming a service name gives
   an identical URL. A temporary expected origin can be corrected immediately
   after provisioning; no sign-in testing is complete until it matches.
   Never add the worker key or DSN to the static website, GitHub source, or
   `EXPO_PUBLIC_*` variables. The website inherits only public settings and the
   API hostname from the API service. The build helper converts that hostname
   into the HTTPS API origin and rejects local addresses and secret keys.
4. After approving the cost, deploy the Blueprint. Wait for the API health check,
   worker startup, and static export to succeed. Render provides HTTPS URLs.
5. Set API `CORS_ALLOWED_ORIGINS` to the exact allocated website origin, without
   a trailing slash. Redeploy the API if the initial value differed.
6. In Supabase **Authentication → URL Configuration**, preserve existing mobile
   redirects, set **Site URL** to the HTTPS website origin, and add these exact
   redirects for the allocated origin:

   - `https://<website-host>/auth/callback?next=welcome`
   - `https://<website-host>/auth/callback?next=recovery`

   Add the plain `/auth/callback` URL if needed by existing integrations.
   Use exact production paths instead of a broad wildcard. New-user email
   delivery also depends on the existing Supabase SMTP configuration and limits.
7. Complete the public checks below, then replace pending delivery status in the
   README with the verified production URL. Future merges to `main` deploy
   automatically; database migrations remain a separately controlled operation.

## Verification and recovery

- Open the API's `/health` URL and expect `status: ok`.
- Open `/map`, `/reports`, and `/auth/callback` directly on the public website;
  SPA rewrites must serve the app rather than return a hosting 404.
- Sign in, load facilities and a profile, and verify API-backed panels without
  localhost URLs or CORS errors. Sign-in alone does not verify email callbacks.
- Verify registration confirmation and password recovery using an authorized
  test account without publishing passwords or email links.
- Verify the administrator's worker heartbeat is online. The worker only creates
  advisory assessments; it does not publish or moderate reports automatically.
- Test the website from a phone using mobile data, independently of this computer.
- If needed, roll back a service to a known-good Render deploy. Inspect the API,
  web build, and worker logs separately. Check Supabase service health as well.

## References

- https://render.com/docs/blueprint-spec
- https://render.com/docs/free
- https://render.com/pricing
- https://supabase.com/docs/guides/auth/redirect-urls
