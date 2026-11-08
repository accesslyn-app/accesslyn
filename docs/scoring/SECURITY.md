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
