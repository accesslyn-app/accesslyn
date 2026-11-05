# Day 10 report moderation

Sign in through Accesslyn with an account already provisioned as an
administrator. **Admin Overview** shows live counts. Open **Review Reports**
to see pending submissions, or use the Verified and Rejected filters.
Select a report to inspect its observation, measurements, and private photos.
Enter a review note, choose Approve or Reject, and confirm the decision.

Approval marks the private report as verified. Rejection marks it rejected.
The report owner sees the new status in My Reports. This workflow does not
publish accessibility features, change scores, or change facilities or pins.

## API

All routes require a Supabase session and a database-backed administrator role.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/admin/dashboard/summary` | Live report and facility counts |
| `GET /api/v1/admin/reports` | Paginated queue by status and optional facility ID |
| `GET /api/v1/admin/reports/{id}` | Private report evidence and review history |
| `GET /api/v1/admin/reports/{id}/images` | Authorized 120-second photo links |
| `POST /api/v1/admin/reports/{id}/decision` | Confirm a pending report decision |

The queue accepts `status` (pending by default, verified, or rejected),
`facility_id`, `limit` (default 20, maximum 100), and `offset` (0–10,000).
It sorts newest first by creation timestamp, then ID. Dashboard totals include
all report and facility records visible to the administrator. Reports with a
legacy under-review status contribute to total reports.

A decision body contains `decision` (approve or reject) and a nonblank
`review_note` of at most 1,000 characters. The response contains the report ID,
status, and review time. Missing credentials return 401, non-admin callers 403,
missing reports 404, and already decided reports 409.

## Transactions and privacy

Migration 008 adds the moderation RPC and summary function. The decision RPC
checks the caller's database role and conditionally updates only a pending
report. PostgreSQL rechecks the condition when competing writers release the
row lock, so only one decision can win. The existing status trigger writes the
reviewer, timestamp, transition, and rationale to the admin-only audit log.
If that write fails, the report update rolls back. Authenticated clients use
the decision function for report updates.

The report owner's API exposes status without the review note. Photo viewing
uses the Day 9 private Storage policies and short-lived signed links.
Administrator accounts are provisioned through the project's existing trusted
role process. No new role was granted during Day 10 implementation.

## Owner acceptance

1. Sign in as an existing administrator and open **Admin Overview**.
2. Open **Review Reports**, choose a report intended for review, and inspect
   its observation and any photos.
3. Enter a note and confirm a decision. Check the status and review history.
4. Check that the owner sees the status in My Reports and that published
   facility accessibility details are unchanged.
5. Repeat on Android when ready.

The live database test uses rolled-back synthetic fixtures. It covers role
checks, approval, rejection, repeat conflict, audit failure rollback, and
the publication boundary. The owner still needs to exercise the live admin
interface and photo viewing.
