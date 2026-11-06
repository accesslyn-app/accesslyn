# Day 7 facilities API

Send the signed-in Supabase bearer token to `GET /api/v1/facilities` or
`GET /api/v1/facilities/geojson`. Both endpoints return only published facilities.

| Parameters | Rules |
| --- | --- |
| `limit`, `offset` | Default 50 and 0. Limit 1–100. Offset 0–10,000. |
| `category` | Optional. One of hospital, clinic, pharmacy, medical_center, other. |
| `lat`, `lon`, `radius_m` | Supply all three. Latitude ±90, longitude ±180, radius over 0 and at most 20,000 meters. |
| `min_lat`, `min_lon`, `max_lat`, `max_lon` | Supply all four. Strictly ordered, at most two degrees per axis. Bounds that cross the antimeridian are rejected. |

Radius and bounds cannot be combined. Invalid queries return 422. Missing or
invalid tokens return 401. The JSON list returns `data`, `count` (this page),
`limit`, and `offset`. Rows contain ID, name, category, optional address,
latitude, longitude, and publication status. Radius results also include
`distance_m` and sort by distance then ID. Other results sort by name then ID.

GeoJSON uses `application/geo+json` and returns a FeatureCollection of Point
features with `[longitude, latitude]`. Pagination is available through
`X-Result-Count`, `X-Limit`, and `X-Offset` response headers.

FastAPI forwards bounded parameters and the caller's token to the
`discover_facilities` Supabase function. The function runs as the caller and
uses the existing RLS policy plus an explicit publication filter. A
`ST_DWithin` geography search uses meters and the existing geography GiST
index. Bounding-box searches use a geometry GiST expression index on published
points. Apply migration 006 before deploying the Day 7 API.

Run [the PostGIS checks](../database/tests/day7_facilities.sql) in the Supabase
SQL Editor as the database owner. The checks roll back their fixtures. The
representative EXPLAIN queries show that each spatial predicate can use its
index.


## Facility details and accessibility features

`GET /api/v1/facilities/{id}` returns the published facility with its UUID, name,
category, nullable address and description, coordinates, and publication status.
`GET /api/v1/facilities/{id}/accessibility-features` returns `facility_id`,
`features`, and `count`. Both routes require authentication, return 422 for an
invalid UUID, and return 404 for a missing or unpublished facility.

Feature responses include the recorded type, availability, condition, and
supported numeric measurements. The API allows width, height, length, and door
width in centimeters and slope in percent. Free-form JSON fields stay out of
the response. A missing record means unknown. Existing feature records have no
independent verification field, so the UI labels recorded availability as
unverified. Facility publication applies to the location.

Day 11 adds `published_fields` and `published_at` to feature responses. Published
fields are selected, reviewed observations. The timestamp is the latest
publication for that feature. Other recorded values remain unverified. See
[controlled publication](publication.md).
