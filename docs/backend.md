# Day 5 backend

FastAPI's app factory configures CORS, documentation, and an HTTP client with
bounded timeouts. The versioned routes share an authentication dependency.
Supabase responses are mapped to typed API responses with generic errors.

Expo uses its existing session to send a bearer access token. FastAPI sends the
token to the configured Supabase Auth `/auth/v1/user` endpoint for signature
verification. This supports the project's configured signing method, including
legacy signing keys, without copying a private signing key. FastAPI then checks
issuer, audience, expiration, and the subject against the verified user.
Verification depends on the availability of Supabase Auth.

The profile lookup uses the same caller token and publishable key against the
Supabase Data API so existing row-level security applies. It filters by the
verified account ID. The Day 2 `profiles` table stores the ID, full name, and role.
Admin authorization is derived from the returned `role` column, and an unknown or
missing role cannot authorize admin access. Authenticated Expo screens continue
to rely on Day 3 session state. Profile fetches the backend profile and
Admin Overview checks backend access, each with loading and retry states.

The Day 5 API covers health, identity, own-profile retrieval, and admin status.
Facility data, maps, reporting, moderation, and production deployment follow in
later milestones.

References: [Supabase JWTs](https://supabase.com/docs/guides/auth/jwts) and
[FastAPI CORS](https://fastapi.tiangolo.com/tutorial/cors/).

Day 10 adds an admin role dependency and the [moderation API](moderation.md).
The database owns the conditional decision and audit transaction.

Day 11 adds the [controlled publication API](publication.md). The database
validates and applies the selected fields and writes the audit entry atomically.

## Day 13 evidence analysis worker

When explicitly enabled, FastAPI runs a bounded worker alongside the API.
PostgreSQL owns the queue, lease, and attempt counter. The worker retrieves
one private photo at a time and saves advisory findings through the job table.
The bundled provider is a local mock. [Configuration and processing](ai.md)

## Day 15 verification worker

Run the separate dry-run process with
`python -m app.workers.verification_worker` from `backend/`.
[Configure the scoped login and test the queue](verification-worker.md).


## Day 18 internal scoring

Migration 014 adds administrator-only immutable score snapshots and trusted-backend
save operations over explicitly published fields. See the [scoring model and API](scoring/SCORING_MODEL.md)
for permissions, formulas, configuration, and rollback checks.
