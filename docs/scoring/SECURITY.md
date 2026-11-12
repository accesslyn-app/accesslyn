# Internal scoring security

Scoring routes require verified JWTs and a database-confirmed administrator role.
Normal users cannot read score snapshots under RLS. Neither community nor admin
clients can directly insert, update or delete snapshots. Saves go through the trusted
backend and existing constrained RPC, with revalidation, publication locks,
fingerprints, idempotency, rate limiting and atomic audit writes.

Day 19 explanations read only the stored scoring result and published input snapshot.
They never fetch reports, photographs, signed URLs, private notes or AI confidence.
Publication IDs/timestamps refer to already-authorized published field provenance.
No public score endpoint, auto-moderation or automatic publication is introduced.
Server secrets stay in ignored backend environment files. The Expo app uses only
publishable configuration. See the [validation report](../acceptance/DAY19_SCORING_VALIDATION.md)
for actual checks and test limitations.

Day 20 adds review-specific RLS: community reads/writes denied; item/feedback
reads require batch ownership or assignment, and only assigned administrators
submit feedback. The JWT-derived actor is rechecked in constrained service RPCs.
Only the creator assigns, starts, cancels or finalizes a batch. All ordinary client
and service-role direct DML grants are revoked. Batch locks, revision checks,
terminal-state checks, unique evidence and atomic audit protect integrity.
Finalized evidence is visible to administrators, including authorized reviewer
comments; do not enter personal medical data, secrets or private-image links.
Sampling uses published scoring snapshots; no private evidence is fetched.
[Day 20 protocol](SCORING_REVIEW_PROTOCOL.md).

Day 21 remediation uses only finalized internal review evidence. All five tables
have admin-read RLS and no ordinary/service-role direct DML. JWT-derived actors
are rechecked in the constrained RPC; owner actions and independent validation are
enforced server-side. Source identifiers cannot be patched. Version and row locks
protect case transitions; source locks and uniqueness prevent duplicates. Evidence,
attempts, events and decisions append without public-data writes. Repository
reference formats reject arbitrary private-file URLs; no attachments are fetched.
Metadata hashes do not prove external artifact contents or test success.
[Remediation protocol](../remediation/REMEDIATION_PROTOCOL.md).

Day 22 analytics/readiness are restricted to existing administrators. New tables use
admin SELECT RLS, no direct client/service DML, backend-controlled audited writes and
immutable history. Source fingerprints are rechecked under SQL locks for snapshot writes.
Acknowledgments leave case decisions unchanged. Internal readiness never grants
deployment/publication authority. Private environment files remain local and ignored.
See ../readiness/INTERNAL_READINESS_POLICY.md for documented demonstration limits.

Day 24 quality tables use existing-admin read RLS and backend-only transactionally
audited actions. No private report/image joins or public quality endpoints. Direct
facility DML remains revoked; correction links use Day 23 RPC. Evaluation/decisions
cannot change facility visibility, score snapshots, review evidence or publication.

Original Day 23 acceptance runs use fixed synthetic inputs and an in-process HTTP mock. The runner is off by default. Admin JWT/RLS guard the consistency and evidence endpoints. The source excludes report photos and signed URLs. Live workflow records are read-only to acceptance operations.

## Facility reconciliation boundary

Migration 021 restricts reads of reconciliation history to existing
administrators. Case transitions use a service-only RPC that rechecks the
administrator actor. Proposal authors cannot review their own revisions.
Facility corrections use the audited directory RPC and preserve its version
and public confirmation rules. Evidence references are restricted to identifiers
and titles, and historical scoring and review evidence are outside this workflow.

Day 26 analytics and readiness use administrator-checked read RPCs. Escalation
and report writes use a separate service-only RPC. Both new tables enforce
administrator-only RLS, and neither policy alters any facility, publication,
score, review evidence, or reconciliation decision.

Day 27 runs database rehearsals in a fresh local cluster bound to a private
Unix socket. Only the disposable cluster receives synthetic users, role
fixtures, and benchmark writes. The live project was queried for migration,
RLS, and facility privilege metadata. Recovery tests verified community
admin denial and that a retry preserves report ownership and identity.
