# Accesslyn API

The default local base address is `http://localhost:8000`.

| Endpoint | Access | Example response |
| --- | --- | --- |
| `GET /health` | Public | `{"status":"ok","service":"accesslyn-api"}` |
| `GET /api/v1/health` | Public | `{"status":"ok","service":"accesslyn-api","version":"v1"}` |
| `GET /api/v1/auth/me` | Signed in | `{"id":"<uuid>","email":"user@example.invalid"}` |
| `GET /api/v1/users/me` | Signed in | `{"id":"<uuid>","full_name":"Example Name","role":"user"}` |
| `GET /api/v1/admin/status` | Administrator | `{"authorized":true,"role":"admin"}` |
| `GET /api/v1/map/markers` | Signed in | `{"data":[...],"source":"demo","count":3}` |
| `GET /docs`, `GET /openapi.json` | Development when enabled | Interactive API and schema |

Send a current Supabase access token as `Authorization: Bearer <access_token>`
for protected requests. Identity email may be null. Profile role is `user` or
`admin`, and the display name may be null. The profile ID is derived from the
authenticated session.

Errors use FastAPI's JSON shape, for example
`{"detail":"Administrator access required."}`.

- **401** for missing, invalid, or expired credentials
- **403** for an authenticated caller without administrator access
- **404** when the caller's profile is unavailable
- **503** when account services cannot be reached or return unexpected data

Health endpoints check the API process and do not require Supabase. Successful
protected responses include `Cache-Control: no-store`.


## Map markers

`GET /api/v1/map/markers` returns demonstration records only. Each marker has a
unique `id`, a display `name`, a `category` (hospital, clinic, or medical_center),
`latitude`, `longitude`, `status: "demo"`, and `is_demo: true`. The `count`
matches the number of records. This endpoint verifies the caller's bearer token
and reads no facility records from Supabase. See [the map guide](map.md).
