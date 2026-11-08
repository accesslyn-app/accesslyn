# Controlled remediation protocol

Day 21 protocol `remediation-1.0.0`. All participants must already be administrators.
This workflow tracks issues in finalized Day 20 review evidence. It never recalculates
scores, edits review evidence, moderates reports, publishes features, or changes
public ratings. The demo-1.0.0 model stays unchanged. Deployment/public scoring
remain deferred. Resolving a case is not legal accessibility certification.

## Source linkage

Create from the exact `source_feedback_id` and `source_issue_code` in frozen review
evidence. The database derives the batch, item and evidence IDs itself, requires a
finalized batch, checks feedback/item/batch consistency and requires the frozen
manifest to contain that exact feedback revision. The issue code must occur in
that revision. A unique feedback/code key prevents duplicate cases. Earlier,
superseded revisions and unfrozen issues cannot be used. Sources cannot be edited.

Day 20 blocks finalization for unresolved calculation/coverage defects. Day 21
therefore tracks residual issues that actually remain in finalized evidence, such
as provenance or stale-context concerns. It does not bypass the earlier gate or
invent issue codes. Resolve blocking review feedback first through Day 20.

## Severity, priority and permissions

Severity describes impact: critical (data integrity/security or unusable workflow),
high (major incorrect behavior), medium (bounded correctness/explanation issue),
low (minor clarity or polish). Priority is an administrator scheduling decision:
p0 urgent, p1 next, p2 planned, p3 backlog. These are internal triage labels, not
accessibility measurements. Severity and source remain fixed; priority changes
require a reason and create an event.

Any administrator may create a case, assign an existing administrator before work
starts, change nonterminal priority, or dismiss an unstarted case with a reason.
Only the assigned owner starts work, appends evidence or submits a resolution.
A validator must be an administrator different from both the current owner and the
person who submitted the resolution attempt. The backend derives identity from
JWT; the database rechecks permissions. No new reviewer/account role is introduced.
Administrator owners can perform administrative triage but cannot self-validate.

## Lifecycle and versions

| From | To | Action |
| --- | --- | --- |
| open | assigned | Assign valid owner |
| assigned | in_progress | Owner starts work |
| in_progress | ready_for_validation | Owner selects evidence and submits summary |
| ready_for_validation | resolved | Independent administrator accepts |
| ready_for_validation | reopened | Independent administrator rejects |
| reopened | in_progress | Owner resumes work |
| open / assigned | dismissed | Administrator supplies reason |

Resolved/dismissed are terminal. A new defect needs a new source issue/case;
terminal history is never reopened or overwritten. Reassignment is allowed only
before work starts, preventing ownership changes from bypassing validation.

Each mutation requires the latest `expected_version`. Under a case row lock, the
database checks version, state and permission, applies changes, increments the
version and appends an event and audit record in one transaction. A stale version
or invalid transition returns 409. A failed event/audit write rolls back the state
change. UI conflicts require refresh and review of current state, not silent retry.
Case creation uses a source advisory lock plus the unique feedback/code constraint.

## Resolution evidence and independent validation

Evidence is append-only metadata, without uploads or URL fetching. Supported types:

| Type | Reference format |
| --- | --- |
| test_result | `test:suite-or-artifact-identifier` |
| commit_reference | `commit:` plus 40 lowercase hexadecimal characters |
| pull_request | `pr:` plus a positive repository PR number |
| documentation | `doc:docs/path/file.md` |
| manual_verification | `manual:check-identifier` |

References are scoped to this repository/local authorized validation records.
Arbitrary URLs, traversal, private-file paths and signed URLs are rejected. Do not
enter secrets, personal medical data or private report/photo information in text.
No file contents or paid inference are fetched or uploaded.

`content_sha256` hashes UTF-8 of PostgreSQL JSONB text containing `type`, `reference`
and trimmed `description`. It is a **metadata integrity hash**, not a hash of an
external commit, test artifact or file. It does not prove a test was run. Validators
must independently inspect the referenced authorized evidence.

A resolution selects 1–20 distinct evidence records belonging to that case and a
nonblank summary. The database freezes the exact evidence IDs, submitter and
summary in a new immutable resolution-attempt row with increasing resolution_version.
A validation names that exact attempt plus the current case version, requires a
reason and stores one accepted/rejected decision per attempt. Owners cannot make
either decision on their own work. Rejection reopens work; resubmission creates a
new attempt, preserving earlier evidence and decisions. Existing evidence may be
explicitly selected again; no implicit evidence substitution occurs.

## Metrics

Global administrator metrics show counts by status/priority and explicit numerator,
denominator and percentage. These describe workflow quality, not accessibility.

- Resolution: resolved / (total minus dismissed) × 100. Dismissed counts separate.
- Reopen: distinct cases with a rejection / distinct cases submitted × 100.
- Validation acceptance: accepted attempts / decided attempts × 100.

Each case counts once for reopen metrics, even after repeated attempts. Percentages
use PostgreSQL numeric rounding to two decimals. Zero denominators return null.
There are no due dates, overdue counts or escalation automation in Day 21.

## Setup and operation

Apply migration 016 after 015. Five RLS-protected tables store cases, append-only
events/evidence, immutable resolution attempts and validation decisions. Ordinary
clients and service-role direct DML are revoked; only the constrained backend RPC
may write. Server-only SUPABASE_WORKER_KEY stays in ignored backend configuration.
No Expo secret or worker configuration change is required.

All APIs begin `/api/v1/admin/remediations`. List and events are bounded/paginated;
case detail includes up to 100 recent evidence/attempt/validation rows while the
full database history is retained. Activity pages contain 50 events by default.
API filters: status, priority, severity, owner_id, source_batch_id, source_issue_code.

1. Finalize a legitimate scoring-quality review with an actual residual issue.
2. From the finalized review item, choose Track remediation, or enter the exact
   frozen feedback UUID and issue code in the tracker.
3. Add title, expected behavior, severity and priority; create and assign the case.
4. As owner, start work, append evidence, select its IDs and submit a resolution.
5. A different administrator inspects the exact attempt/evidence and submits a
   reasoned independent decision. Rejection requires owner follow-up and resubmission.
6. Inspect the immutable source, activity, decisions and metrics. A one-admin team
   can test owner actions but cannot close a case by self-approval. Do not grant
   another account administrator access merely to bypass that restriction.

Expo routes: `/remediations` and `/remediations/[id]`, protected by existing admin
navigation. No public remediation endpoint or automated closure is provided.
