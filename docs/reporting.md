# Day 9 accessibility reporting

Open a published facility and select **Report accessibility**. Choose an
accessibility feature, state whether it was present, absent, or unknown, and
describe the observation. Optional measurements use the units on the form.
Reports start pending. They do not update published accessibility features or
ratings. Open **My Reports** to see your submissions and their statuses.

## API and storage

| Endpoint | Behavior |
| --- | --- |
| `POST /api/v1/facilities/{id}/reports` | Create the signed-in caller's pending report |
| `GET /api/v1/reports/me?limit=20&offset=0` | Page through the caller's history, newest first |
| `GET /api/v1/reports/{id}` | Private detail, subject to owner and reviewer RLS |
| `PUT /api/v1/reports/{id}/images/{slot}` | Upload raw photo bytes to slot 1–3 on the caller's pending report |
| `GET /api/v1/reports/{id}/images` | Get authorized photo references with 120-second signed URLs |

Create accepts `feature_type`, `observation`, nullable `is_available`,
optional `measurements`, and an optional UUID `request_id`. The app holds the
same UUID when retrying a submission. Reusing it with a different observation
returns 409. Facility, owner, and pending status are checked server-side.
Malformed inputs return 422. Unknown and inaccessible private reports return
404. The list defaults to 20 results and allows at most 100 per page.

Choose up to three JPEG, PNG, or WebP images, each at most 5 MiB. FastAPI verifies
the decoded file and stores it under a generated path in the private
`report-images` bucket using the caller's token. Client names and media types
do not determine storage paths or file validation. Day 2 RLS controls reads
and writes. Migration 007 adds nullable availability and sets the bucket's
5 MiB limit. The three-slot limit applies to this API.

Report creation precedes photo upload. If an upload fails, the report remains
in My Reports. Retry from the form while it is open or choose **View saved
report**. A retry with the same bytes can finalize a photo whose metadata write
was interrupted. Uploaded objects without finalized metadata are private and
do not appear in the app. Photo URLs expire after two minutes. Refresh photos
if a URL expires.

## Owner acceptance

1. In Expo, open a facility and submit a real observation without a photo.
2. Verify the Pending status, then find the report under **My Reports** and
   open its details.
3. When ready, submit another legitimate observation with a small JPEG, PNG,
   or WebP and verify the attachment loads on the private report page.
4. Repeat on Android and check that leaving the photo picker without choosing
   a file leaves the form usable.

Automated upload tests use simulated Storage responses. The shared project's
private bucket settings and ownership policies were checked without posting a
synthetic report or photo to the owner's account.
