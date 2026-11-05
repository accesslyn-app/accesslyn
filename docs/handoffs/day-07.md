# Accesslyn Day 7 teammate handoff

## Completed tasks

- Replaced demo pins with real medical facility locations from Supabase/PostGIS.
- Added authenticated facility list, category, radius, viewport, and GeoJSON queries.
- Added bounded viewport updates, a 5 km map-center search, and facility pin details.
- Applied migration 006 and imported five approved Yerevan locations. Pin coordinates
  are approximate, and accessibility information is unavailable.
- Verified real pins, addresses, nearby search, and refresh in the web preview.
  The project owner confirmed the preview worked.
- Passed 29 backend tests, 31 app tests, live PostGIS and security checks, and
  web and Android bundle exports.

## Where to find the work

- [Facility API and PostGIS queries](../facilities-api.md)
- [Facility sources and import procedure](../data-sources.md)
- [Map behavior and owner test steps](../map.md)
- [Day 7 GitHub pull request](https://github.com/accesslyn-app/accesslyn/pull/5)

## Teammate setup

Pull `main`. Use the project's existing Supabase URL and publishable key.
Migration 006 and the seed are already applied to the shared Supabase project.
For a fresh database, apply migrations in order and review the seed before
importing. Start FastAPI and Expo using the [local setup guide](../deployment.md).

Android device acceptance is separate from the successful Android bundle build.
