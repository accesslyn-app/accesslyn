# Day 31 — Profile improvements

This is Day 1 of the improvement plan, recorded after the original Day 30.
Every subsequent implementation day must append the next numbered README row.

## Delivered

- Shared community and administrator profile panel with responsive layouts.
- Optional profile photo, initials fallback, change/remove controls, and removal
  confirmation. The server normalizes photographs to a 512 × 512 JPEG, removes
  EXIF/location metadata, rejects animated or invalid files and excessive image
  dimensions, and enforces a 2 MB input limit.
- Private `profile-avatars` bucket with owner-scoped reads, inserts, and deletes.
  Unique object paths prevent overwrites and cache confusion. Replaced images
  are deleted after the database update; failed updates clean up the new image.
- Editable full name (1–80 characters) and short bio (up to 280 characters),
  cancel/save states, validation, and conflict detection for concurrent edits.
- Membership date from the profile's immutable `created_at` and a real owner-
  filtered count of submitted reports. A failed count displays unavailable, not
  a fabricated zero. Account email and role are read-only in this editor.
- Profile details are not published on facility pages. Existing profile RLS still
  allows authorized administrators to read profile records; avatar storage is
  owner-only. No new public profile directory is introduced.

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/v1/users/me/account` | Owner profile, contribution count, temporary avatar link |
| PATCH | `/api/v1/users/me/account` | Update name/bio using `expected_updated_at` |
| PUT | `/api/v1/users/me/avatar` | Validate and save a binary JPEG/PNG/WebP upload |
| POST | `/api/v1/users/me/avatar/remove` | Remove the photo and restore initials |

All operations use the verified caller's identity and user-scoped Supabase
requests. Names, bios, photos, and timestamps cannot change a user's role or ID.
Avatar links expire after one hour; refresh the profile to renew one.

## Database and validation

Migration: `database/migrations/20261122103352_profile_improvements.sql`.
Security rehearsal: `database/tests/day31_profile_security.sql`; synthetic
accounts and object metadata are rolled back. It verifies owner updates,
cross-owner isolation, role-change rejection, bio limits, avatar reference
constraints, private bucket configuration, and upload/read storage isolation.

Backend tests cover image normalization and metadata removal, ownership,
contribution filtering, invalid input, concurrent edits, avatar replacement,
removal, rollback cleanup, and missing authentication. App tests cover editing,
cancel/invalid input, picker cancellation, oversize rejection, and confirmed
photo removal. TypeScript, lint, full test suites, and production exports are
required before merging.

## Owner checks

On https://accesslyn.vercel.app, open Profile (or Admin Profile):

1. Confirm initials, name, membership date, and report count.
2. Edit the name/bio, save, and reload to confirm persistence; try Cancel too.
3. Add a small JPEG/PNG/WebP photo, reload, then change it and remove it.
4. Repeat photo selection and editing in Expo Go on Android.

Password and email changes belong to improvement Day 2; existing authentication
continues to use the production redirects configured during deployment.

Security advisors were reviewed after the migration. No new profile-related
finding was reported. Pre-existing privileged-RPC notices and the disabled
leaked-password check remain for the planned security review:
[RPC advisory](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable),
[password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

Implementation checks passed: 366 backend tests, 95 app tests, backend/frontend
lint, TypeScript checking, web and Android exports, and the rollback SQL security
rehearsal against Supabase. Physical Android photo selection remains an owner
acceptance check.
