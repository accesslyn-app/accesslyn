# Day 11 controlled publication

An authorized administrator can turn a verified report into reviewed facility
information. On **Admin Overview**, open **Publication queue** and select a
candidate. Compare current and proposed values, select the fields to publish,
enter a reason, and confirm. A new feature requires an explicit availability
observation. Dismissing a candidate records the reason and leaves facility
information unchanged. Each report can receive one publication decision.

The facility page labels the selected availability and measurements as
published and shows the date of the last reviewed publication for that feature.
Other recorded values retain their unverified status. The page displays
reviewed observations without assigning a compliance classification.

## API

All routes require a signed-in administrator.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/admin/publication-candidates` | Verified, undecided reports for published facilities |
| `GET /api/v1/admin/reports/{id}/publication-preview` | Current and proposed values and a concurrency token |
| `POST /api/v1/admin/reports/{id}/publish` | Publish selected observed fields |
| `POST /api/v1/admin/reports/{id}/dismiss-publication` | Dismiss without changing the facility |
| `GET /api/v1/admin/publications` | Private publication and dismissal history |

Queue and history accept `limit` (1–100, default 20) and `offset` (0–10,000).
Publish accepts `expected_version`, `include_availability`, `measurement_keys`,
and a reason. Dismiss accepts a reason. Both return the report ID, publication
status, and decision timestamp. A stale or decided candidate returns 409.

## Database and privacy

Migration 009 uses one transaction for the selected feature update and
append-only audit entry. The database locks the source report and serializes
publications for the same facility and feature. It derives the target from the
report, validates measurements by feature type, and rejects stale previews.
Direct feature writes from signed-in app roles go through the publication
function. Existing public-read policies remain in effect.

Private audit entries link the report, feature, reviewer, previous and resulting
values, and reason. The public feature exposes only the published fields and
publication time. Report photos and internal review notes remain private.
Moderation status, ratings, facilities, and map markers are unaffected by a
publication decision.

## Owner acceptance

1. Sign in as an existing admin. Open Publication queue with a verified report
   intended for publication.
2. Check the preview, select only the intended fields, and confirm with a reason.
3. Check Publication history and refresh the facility page. Verify the selected
   values and publication label.
4. Use a separate candidate to check dismissal. Its facility values should stay
   the same. Repeat on Android when ready.

Database verification uses rolled-back fixtures. It covers selected-field
updates, stale previews, one decision per report, denial to ordinary accounts,
dismissal, and rollback on audit failure.
