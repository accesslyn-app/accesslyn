# Accesslyn database — Day 2

Supabase project: `accesslyn` (`ocpyayypewetbrsydqxi`), Frankfurt.
PostgreSQL authentication is provided by Supabase Auth. PostGIS lives in
`extensions`. Never commit passwords, service-role keys, or signed photo URLs.

## Reproducing the database

Run each migration once, in order, in a Supabase SQL Editor session as `postgres`:

1. `database/migrations/001_enable_postgis.sql`
2. `database/migrations/002_create_core_tables.sql`
3. `database/migrations/003_auth_and_security.sql`
4. `database/migrations/004_private_report_storage.sql`
5. `database/migrations/005_safe_table_defaults.sql`

Migrations 002–005 use transactions. Do not rerun successfully applied files.
Do not drop tables to resolve a migration error. Inspect the error first.
The dashboard SQL snippets are a convenience; repository migrations are the
reproducible source. SQL Editor execution does not populate Supabase CLI migration
history automatically.

## Tables and relationships

| Table | Relationship and purpose |
|---|---|
| profiles | One per `auth.users` account; name and `user` / `admin` role |
| facilities | Medical facilities with generated PostGIS geography |
| accessibility_features | Unique feature type per facility |
| accessibility_reports | Facility reports linked to their submitting profile |
| report_images | Private Storage paths linked to reports |
| ai_verifications | At most one AI verification per report |
| accessibility_ratings | At most one calculated rating per facility |
| audit_logs | Trusted records of facility/report status changes |

All eight tables have RLS. Nine named lookup indexes include a GiST geography
index. Primary keys and unique constraints create additional indexes.
Missing scores remain NULL. This setup does not implement an AI model, ontology
thresholds, or a scoring formula; those belong to later project work.

## Authentication and roles

The `on_auth_user_created` trigger creates a profile after registration.
`full_name` is copied from user metadata, but `role` always starts as `user`.
Existing accounts are backfilled without overwriting profiles.
Users may update only their own `full_name`. They cannot write their role.
Administrator checks use a security-definer function in the unexposed `private`
schema with a fixed empty search path and explicitly restricted execution.

No permanent administrator account was selected or promoted during Day 2.
After the intended administrator has registered, a trusted operator can run the
following in the SQL Editor, replacing the UUID with the intended account ID:

```sql
UPDATE public.profiles SET role = 'admin' WHERE id = '<registered-user-uuid>'::uuid;
```

Never expose an unrestricted role-changing function to clients. A client-supplied
role or metadata field is not trusted. Privileged credentials stay on the server.

## Access matrix

| Data / operation | Visitor | Signed-in user | Administrator |
|---|---|---|---|
| Verified facilities, features, ratings | Read | Read | Read / manage |
| Pending facilities and related data | None | None | Read / manage |
| Profiles | None | Read own; edit own name | Read profiles; edit own name |
| Reports | None | Submit pending report for verified facility; read own | Read / review |
| Photo references | None | Read own; add/remove while report pending | Read for review |
| AI results | None | Read own | Read for review |
| Audit records | None | None | Read |

AI results, audit records, and role assignments are written only through trusted
operations. Status changes automatically write an audit record. The service-role
backend can bypass RLS and must validate requests itself.

## Private photos

Bucket: `report-images`, private, maximum 10 MiB per image, JPEG / PNG / WebP.
Object path: `<user UUID>/<report UUID>/<filename>`.
The report must exist and belong to the uploading user. Upload/removal is allowed
only while the report is pending. Owners and administrators may read images;
anonymous access is denied. No update policy is provided, so evidence cannot be
overwritten through an upsert. Use the Storage API for object operations; never
insert/delete rows in `storage.objects` directly.

An authenticated client with read permission may use Supabase Storage's
`createSignedUrl(path, 60)` for a short-lived URL. Anyone possessing an unexpired
signed URL can use it, so do not publish or log those URLs. File content validation
and the eventual mobile upload/view flow are later application work.

## Verification

Run `database/tests/day2_security.sql` as `postgres`. It creates temporary Auth
and application fixtures inside a transaction, impersonates anonymous, owner,
second-user and administrator roles, and rolls everything back. It fails with an
exception if an assertion fails. Successful output is one `PASS` row.

Coverage: profile creation; ignoring a metadata admin claim; own-profile update;
role-escalation denial; anonymous visibility/write restrictions; report submission;
report impersonation and self-verification denial; cross-user report/photo privacy;
administrator review; audit attribution; locked reviewed evidence; private bucket
limits; presence of Storage policies; generated PostGIS geography.

These are database integration tests, including the authorization helper used by
Storage policies. They do not perform an HTTP photo upload/download or a real
email signup. Those flows require the later application and real login sessions.
All test users and reports are rolled back; no verified real-world accessibility
claims or invented medical facilities are retained.

References: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security),
[Storage access control](https://supabase.com/docs/guides/storage/security/access-control),
[Private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals).

New public tables automatically receive RLS through an event trigger. Default
client table grants are revoked for tables created by `postgres`, so future
migrations must explicitly grant intended operations. The test suite verifies
this using a probe table that is rolled back.

Day 9 migration `007_report_observation.sql` adds nullable `is_available` to
accessibility reports and sets the private `report-images` bucket size limit
to 5 MiB. The existing owner and reviewer policies remain in force.
See the [reporting guide](reporting.md).

Migration `008_report_moderation.sql` adds the decision and summary functions
and records review notes in existing admin-only audit entries. It routes
client report updates through the decision function. See [moderation](moderation.md).

Migration `009_accessibility_publication.sql` adds public per-field publication
metadata and uses the existing private audit log for report provenance. See
[controlled publication](publication.md).

## Migration 010

`010_ai_analysis.sql` creates the evidence-analysis queue, admin read policy,
and backend-only enqueue and claim functions. Findings are stored with the job
so completion and its results are written together. Run the rollback fixture
in `database/tests/day13_ai_analysis.sql` after applying the migration.

## Migration 011

`011_verification_assessments.sql` adds immutable administrator assessment
history and two RPCs for linked evidence selection and trusted backend saves.
The rollback fixture is `database/tests/day14_verification.sql`.

## Migration 012

`012_verification_jobs.sql` creates the durable verification queue, admin
read policy, scoped worker role, and lease-based claim and settlement
functions. `database/tests/day15_verification_jobs.sql` checks these
boundaries with rollback fixtures.

## Migration 013

`013_verification_worker_reliability.sql` adds worker heartbeats, linked
recovery jobs, audit event indexing, and worker-instance fencing. Existing
Day 15 events remain available in the audit log.


## Day 18 internal scoring

Migration 014 adds administrator-only immutable score snapshots and trusted-backend
save operations over explicitly published fields. See the [scoring model and API](scoring/SCORING_MODEL.md)
for permissions, formulas, configuration, and rollback checks.

## Day 20 scoring reviews

Migration 015 adds scoring_review_batches, scoring_review_items,
scoring_review_feedback and scoring_review_evidence with RLS and backend-only RPC
writes. Feedback revisions append; batch row locks serialize transitions and
finalization. Evidence is unique per batch with parsed-manifest and SHA-256
constraints. Candidate and summary RPC reads require administrators. Reviews have
no write path to scores or public data. [Review protocol](scoring/SCORING_REVIEW_PROTOCOL.md).

## Day 21 remediation

Migration 016 adds remediation_cases, remediation_events, remediation_evidence,
remediation_resolution_attempts and remediation_validations. RLS allows admin
reads and blocks ordinary writes. The service-only remediation_action RPC derives
source links from frozen review feedback, serializes case mutations, binds evidence
to attempts, rejects self-validation and appends events/audits atomically.
Source/evidence foreign keys do not cascade-delete finalized history. Metrics count
reopened cases once and decisions by attempt. [Protocol](remediation/REMEDIATION_PROTOCOL.md).

## Migration 017

Adds remediation_escalation_events, separate unique per-event acknowledgments and
internal_readiness_snapshots. All admin SELECT RLS; no ordinary/service direct DML.
readiness_source is an admin-only single-statement source read; readiness_action is a
server-only constrained RPC checking existing actor role, serializing Day 22 writes and
locking source state for stale checks. Immutable snapshot canonical JSON/hash constraints,
policy/fingerprint uniqueness and event cycle uniqueness preserve history. No cascade
removal or changes to scoring/review source evidence. See Day 22 policy and rollback test.

Migration 018 adds facility management version and creation request UUID, version trigger
and server-only manage_facility RPC. Direct client/service facility DML revoked;
admin read/public verified-row RLS retained. Version locks and atomic before/after audit
protect directory changes; no hard delete. See FACILITY_MANAGEMENT.md.

Migration 019: facility_quality_runs, facility_quality_findings and facility_quality_events.
Existing admin SELECT RLS; no direct service/client DML. Canonical pair constraints,
run fingerprint/request uniqueness, finding versions, transaction locks and append-only
events preserve quality evidence. facility_quality_source returns only directory metadata;
facility_quality_action records derived evaluation and review decisions; quality_metrics
is admin-only. No facility/scoring/publication writes by these operations.

Migration 020 adds integration_acceptance_runs, integration_acceptance_results and demonstration_readiness_reports. Existing admins read via RLS. Server-only RPC writes evidence and audit metadata atomically. Unique request IDs and report fingerprints support retries.

### Migration 021 — Facility reconciliation

Cases reference quality findings and evaluated facility versions. Proposal
revisions, evidence, decisions, and events form an append-only history with
administrator read policies. The service-only reconciliation RPC validates the
actor and case version and applies approved revisions through `manage_facility`
in the same transaction as the application event. The proposal UUID uniquely
identifies the application outcome. Verification reuses the facility quality RPC.

### Migration 022 — Reconciliation analytics and readiness

Adds administrator-read reconciliation escalation and acknowledgment tables.
The service RPC deduplicates evaluations and serializes acknowledgments. It
also saves version 1.1.0 readiness reports in the existing immutable report
table after checking a locked source fingerprint. Earlier report versions
retain their existing rows and API.
