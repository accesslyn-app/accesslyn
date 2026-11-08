# Day 23: Facility directory management

2026-11-09. Scope agreed directly with owner: create/edit facilities, coordinates
and directory visibility. This replaces the previous management placeholder.
Other proposed Day 23 readiness work remains deferred, not silently marked complete.

Admin → Facilities lists all directory states with category/status filters and
bounded 20-row pages. Add a facility opens a hidden draft. Enter name, category,
address, optional description, decimal latitude/longitude, and reason/location source.
Review the summary. Public additions, edits and hiding a visible facility require an
explicit confirmation. Save, then refresh the community directory/map to see changes.

pending = hidden draft; verified = directory-visible location; rejected = hidden.
These existing database status names are retained for compatibility. Directory
verification does not certify accessibility and creates no feature, rating, report,
score or review evidence. Existing reports and immutable history are retained when
hiding; physical deletion is not exposed. Hidden locations cannot receive new
community reports under existing RLS. Existing owner report access remains unchanged.

Migration 018 adds management_version, a UUID creation request key, version trigger
and constrained server-only manage_facility RPC. JWT-derived actor must already be
an admin. Row lock + expected_version returns 409 for stale edits, leaving unsaved
form values available. Close/reopen to load latest. Creation retries reuse one
request UUID and return the existing record; a changed draft should use a new form.
This prevents retry duplication, not semantic duplicate names or addresses.

Direct authenticated/service INSERT/UPDATE/DELETE privileges on facilities are
revoked, superseding Day 2 direct-admin CRUD permission. Public/admin SELECT RLS is
unchanged. Use the API/RPC for future writes; SQL Editor maintainer operations remain
possible. Existing publication/security-definer operations are unaffected. No new
role, credential or public read access is granted. Private environment files ignored.

SQL validates coordinates, fields and explicit public-change confirmation. Trigger
regenerates version while PostGIS generated geography follows coordinates. Every
operation writes admin-only before/after metadata and reason atomically; the existing
status-change audit remains. No external geocoder is used. Administrator must verify
location source and legitimate directory visibility before confirmation.

API /api/v1/admin/facilities:
GET with category/status/limit(1–50)/offset(0–10000); POST requires request_id.
GET /{uuid} loads latest record; PUT /{uuid} requires expected_version.
Bodies contain name, category, address, description, latitude, longitude, status,
reason and confirmed_public_change. Unknown fields forbidden. Missing JWT 401,
nonadmin 403, unknown record 404, stale version 409, invalid input 422, upstream 503.
Existing public GET /api/v1/facilities and GeoJSON discover only verified rows.

Owner test: add a sourced facility as pending; verify absent from community map.
Edit its address/coordinates, review and confirm verified status; refresh the map
and inspect the public detail. Set pending again with reason/confirmation, refresh,
and verify hidden. Two admin tabs editing one version must produce a conflict on
the second save. Do not publish fabricated test facilities into the real directory.

Day 24 adds Facility data quality and duplicate review links. A finding opens the
exact facility in this same editor using ?edit=<uuid>; corrections retain all Day 23
confirmation/version/audit rules. Re-evaluate separately to update finding history.
