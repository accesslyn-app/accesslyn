# Facility data quality — facility-quality-1.0.0

Day 24 adds advisory checks to the Day 23 directory workflow. Findings never merge,
delete, hide, publish, reassign reports or copy accessibility scores. Corrections use
manage_facility through the existing editor, with version checks and public-change
confirmation. No private report/photo data is part of evaluation input or responses.

## Rules

- MISSING_NAME (high): normalized name empty.
- MISSING_COORDINATES / INVALID_COORDINATES (high): missing, non-finite or outside
  latitude -90..90 / longitude -180..180. Existing write checks reject invalid input;
  quality logic supports legacy/mocked malformed records without accepting them.
- SUSPICIOUS_NAME (medium): normalized placeholder test/test facility/unknown/
  untitled/placeholder/n a or fewer than three normalized characters.
- INCOMPLETE_ADDRESS (medium): fewer than eight normalized characters or no building
  number. This documented demonstration heuristic can flag legitimate unnumbered
  Armenian addresses; administrators must review and may dismiss with reason.
- INCOMPLETE_METADATA (low): recommended description missing.
- SUSPICIOUS_COORDINATES (medium): both absolute coordinates below 0.000001.
  Near (0,0) is suspicious under this policy, not inherently invalid or auto-corrected.
- EXACT_DUPLICATE (high): same nonempty normalized name and address, at most 1m apart.
- POSSIBLE_DUPLICATE (medium): within 100m and normalized name similarity >=0.82
  or an identical normalized address of at least eight characters.
- STALE_QUALITY_RESULT is derived information at read time when either source
  management_version differs; it is not persisted as a separate redundant finding.

Normalization is Unicode NFKC, casefold, replace non-word/non-space punctuation
with spaces, collapse whitespace. It preserves Armenian script and does not invent
transliteration or external IDs. Name similarity is Python SequenceMatcher with
no autojunk; it is heuristic, not identity proof. Distance uses Haversine, radius
6371008.8m, clamps rounding errors, uses unrounded distance for thresholds and rounds
only displayed distance to 0.001m. Bands 0–25m inclusive and >25–100m inclusive.
Beyond 100m no name-only candidate. Valid decimal coordinates are preserved; no
implicit (0,0), rounding-based identity, swapping or locality inference is applied.
A globally valid swapped pair cannot reliably be inferred without a trusted source.

## Scope, fingerprints and history

The full directory, including hidden rows, is evaluated at one statement snapshot,
limited to 200 facilities (at most 19900 pairs). Above that cap, fail with controlled
unavailable response rather than truncate. Scale requires an approved paged/spatial
candidate design. All directory metadata and versions sorted by UUID are hashed as
SQL JSONB UTF8 SHA256. Input fingerprint hashes compact sorted-key JSON of source
fingerprint and policy version. Changing rules requires a new version/migration.
All facilities, not a selected subset, are covered by directory_all_200 scope.

Preview is read-only. Record requires preview fingerprint, confirmation and request
UUID. Backend derives findings and actor. SQL rechecks source under table locks,
checks source versions and records a completed run/findings/audit atomically. Identical
policy/input returns original run (HTTP 200); new returns 201. Request UUID reused
with different input is 409. This synchronous implementation never leaves durable
running/failed partial rows: failures roll back; status values reserve future worker use.

Candidate IDs are ordered UUID pairs, self/reversed pairs rejected, one finding per
run/pair/rule. Historical runs may repeat a condition after source changes; metrics
count historical findings, not unique current facility defects. Source evaluation
versions and explanations remain frozen; comparison screens explicitly show current
facility metadata alongside evaluated/current version numbers.

open → acknowledged → dismissed (or open → dismissed), with reason and confirmation
for dismissal. These actions use optimistic finding versions. A stale second
administrator decision returns 409. Events are append-only. Dismissal preserves both
facilities and does not prove duplication. Re-evaluation reruns the current bounded
directory; a new input run supersedes the targeted old finding and links replacement
finding/new run. If absent, condition is no longer found; if present, replacement
still needs review. Same-input re-evaluation keeps status and adds history. Merely
opening the editor never resolves a finding. Historical unrelated findings are not
automatically superseded. Review the latest run and use explicit re-evaluation.

## Access and limitations

Existing admins only, JWT validated by API; admin SELECT RLS, service-only audited
write RPCs, no direct quality DML, no public quality endpoint. Direct facility DML
remains revoked. Quality operations touch only quality tables/audit. Existing score,
review and publication evidence is untouched. No deployment or public scoring release.
Per-actor process-local throttles reuse internal 120 reads/20 writes per minute;
shared rate limiting is a production scaling requirement, not claimed implemented.
Large campuses, departments and translations can generate false positives/negatives.
Human source inspection is essential; no geocoder, AI merge or credential in Expo.

Acknowledgment/dismissal also reject changed facility/candidate versions with 409; re-evaluate first. The UI hides these decisions for stale findings.

## Reconciliation

Open a case from a current finding to investigate the records and record evidence.
An independently approved revision can correct directory metadata or coordinates.
Verification runs the existing quality policy on the updated directory and records
remaining findings for the affected records. See the
[reconciliation protocol](RECONCILIATION_PROTOCOL.md).
