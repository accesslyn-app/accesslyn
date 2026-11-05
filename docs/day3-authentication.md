# Day 3 — mobile authentication

Day 3's plan was requested from the `Project` chat after Day 2. Its scope is
Supabase authentication and role-aware mobile navigation. Maps, reports, live
administration, and FastAPI endpoints are later-day work.

## Tasks and implementation

- Connect the existing Expo SDK 58 app to the existing Supabase project.
- Replace starter screens with branded login, registration, password-reset,
  community home, and administrator workspace screens.
- Register with full name, email, password and password confirmation.
- Handle email confirmation without disabling Supabase's confirmation requirement.
- Restore sessions on launch and refresh; support local-device logout.
- Retrieve the role from `public.profiles`, never from editable user metadata.
- Protect user/admin groups and show safe loading and retry states.
- Handle confirmation/recovery callbacks and new-password submission.
- Test web behavior and export the Android bundle.
- Document and publish the implementation on `day3/mobile-auth`.

## Run locally

From `mobile/`:

```bash
npm ci
cp .env.example .env
# Fill .env with your project's URL and publishable key.
npm run web -- --port 8082
```

The preview is available at `http://localhost:8082`. Keep that terminal running.
A stopped preview server produces a connection-refused page. Do not repeatedly
request new confirmation emails just because the local server stopped.

Only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` belong
in the mobile environment. They are public client configuration. The actual
local `.env` is ignored by Git; no service-role key or database password is used.

## Architecture

`src/app/` remains the Expo Router root. Shared form components live outside
routes. AuthProvider subscribes to Supabase Auth, restores the stored session,
then loads the profile before allowing protected navigation. It clears old role
data on every session change and ignores stale profile responses. A failed
profile lookup leaves protected groups unavailable and offers retry/sign-out.

Supabase's browser storage is used on web; AsyncStorage is used on native.
Auto refresh follows native AppState. Native AsyncStorage is not encrypted secure
storage; deployments with stronger local-device requirements should adopt an
audited encrypted adapter. Never log or publish tokens or password values.

Role-aware navigation is a UI control. Day 2 RLS remains the data security
boundary. No database migrations or permission weakening were needed for Day 3.
The administrator screen contains clearly labeled future features, not invented
statistics. The former `/explore` starter link now resolves through account entry.

## Confirmation and password reset

PKCE email links must be opened in the same browser/device that requested them,
where the verifier is stored. Expired links or links opened elsewhere show a
safe error and recovery instructions. Registering an existing email and requesting
a password reset use generic messages to avoid revealing account existence.

The following four URLs were explicitly approved and saved in Supabase Auth's
redirect allow list:

- `http://localhost:8082/auth/callback?next=welcome`
- `http://localhost:8082/auth/callback?next=recovery`
- `accesslyn://auth/callback?next=welcome`
- `accesslyn://auth/callback?next=recovery`

The default Site URL remains `http://localhost:3000`; the app always supplies its
explicit allowed redirect. For deployment, add the actual HTTPS callback URLs and
review the default Site URL. Do not use development wildcards in production.

Native email callbacks require a development/production build with the
`accesslyn` scheme registered. Expo Go does not install that custom scheme.
Device testing is still required before mobile release. Do not disable email
confirmation or grant public data access to make testing easier.

## Reproducible checks

```bash
npm run typecheck
npm run lint
npm test -- --watch=false
npx expo export --platform android --output-dir /tmp/accesslyn-android-export
```

The three AuthProvider tests cover immediate privilege clearing on logout, stale
administrator responses after account switching, and fail-closed profile errors
with successful retry. Android export validates bundling, not device execution.

For database regression checks, run `database/tests/day2_security.sql` as
`postgres` in Supabase's SQL Editor. It rolls back its temporary records.

## Verification status

- Verified on web against Supabase: Gmail registration and confirmation, password
  sign-in, session restoration after refresh, normal-user dashboard denial, and
  sign-out with protected routes blocked.
- Verified the administrator dashboard with an approved temporary role change.
  Restored the test profile to `user` and verified the community screen.
- Reran the Day 2 database security suite against the existing Supabase project.
- Accesslyn opened on Android in Expo Go. Supabase returned HTTP 429 for signup
  and password recovery during the device test. The default sender shares a
  project-wide quota of two emails per hour for those operations. Use a confirmed
  account to test sign-in without consuming the email quota.
- Password recovery through a completed password change, Android sign-in and
  session restoration, and custom-scheme callbacks in a development build still
  need end-to-end verification.

See [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)
and [custom SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp).

## Manual acceptance checklist

1. Register and confirm an email; verify a `user` profile was created.
2. Sign in, refresh, and verify the session restores to community home.
3. Open `/dashboard` as a normal user; verify it redirects away.
4. Grant a nominated test profile `admin` through the trusted SQL Editor,
   refresh its session, and verify the administrator workspace.
5. Immediately restore the test profile to `user`, refresh, and verify denial.
6. Sign out; verify protected URLs cannot be opened, then sign in again.
7. Try invalid credentials and duplicate registration; check safe responses.
8. Request a password reset; follow the link on the same device, enter a new
   password yourself, then sign in again.
9. Repeat session restoration, navigation, and deep links on an Android device.

No permanent administrator is assigned by this implementation. Temporary role
testing must always be reversed. Do not commit personal account identifiers,
passwords, recovery links, screenshots containing tokens, or `.env` files.

References: [Expo Router authentication](https://docs.expo.dev/router/advanced/authentication/),
[Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/),
[Supabase React Native Auth](https://supabase.com/docs/guides/auth/quickstarts/react-native),
[Native linking](https://supabase.com/docs/guides/auth/native-mobile-deep-linking).
