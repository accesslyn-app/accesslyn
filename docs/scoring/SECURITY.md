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
