# Internal readiness policy

`readiness-1.0.0` is a deterministic gate assessment of internal workflows.
It never authorizes deployment, accessibility claims, public scoring or publication.
Both permission flags are always false; no deployment or publication endpoint is
called. The scoring model remains demo-1.0.0.

| Gate | Evidence |
| --- | --- |
| G1 Test health | Version-controlled required backend/app suite attestation |
| G2 Security | Version-controlled changed-scope security check attestation |
| G3 Review integrity | Nonempty frozen review evidence; every canonical text SHA256 and parsed manifest match |
| G4 Remediation integrity | Day 21 lifecycle/independence regression attestation |
| G5 Critical cases | No nonterminal P0 |
| G6 Escalations | No unacknowledged current critical crossing |
| G7 Owner acceptance | Separate explicit Day 20 and Day 21 acceptance |
| G8 Data boundaries | Version-controlled isolation regression attestation |

Missing/failed attestations, missing/corrupt review evidence, unresolved P0,
unacknowledged critical escalation or missing owner acceptance produce blocked.
Overdue noncritical cases and unresolved P1 produce needs_attention after blocking
gates pass. Otherwise ready_for_internal_review. No numerical readiness score.
Malformed review canonical data fails the integrity gate. Empty production review
evidence remains a blocker even if synthetic rollback tests passed.

Evidence lives in backend/app/scoring/readiness_evidence.json. It is a reviewed
historical attestation, not live CI monitoring. Each entry has a status and source
reference. Record new failures explicitly; never infer acceptance from moving days.
Day 21 owner testing was confirmed in chat on 2026-11-09; Day 20 remains pending.
No browser/API form can mark these attestations passed or change policy.

A read-only admin RPC obtains all source rows at one database statement snapshot:
cases, lifecycle events, attempts, validations, finalized review evidence,
escalations and acknowledgments, sorted by UUID. SQL JSONB text is hashed SHA256
as source_fingerprint. The API rejects populations over 20000 source rows rather
than silently truncating. This demonstration implementation requires scoped/streamed
processing before larger deployments; it is not a production analytics warehouse.

Input fingerprint is SHA256 of compact, sorted-key UTF8 JSON containing source
fingerprint, policy versions/thresholds, attestations and case level/cycle/age bucket.
The calculation timestamp and continuously changing exact durations are excluded
from the input fingerprint. Crossing a policy boundary, changing any source or
attestation makes old snapshots stale; elapsed time within a bucket alone does not.
Frozen snapshot metrics reflect the saved instant. SQL canonical_manifest preserves
the exact backend text; manifest_sha256 hashes its UTF8 bytes. Snapshots and separate
acknowledgments are append-only through constrained server-role RPCs.

POST snapshots accepts only the preview fingerprint. The backend recomputes all
inputs; changed inputs return 409. SQL locks source tables while comparing the
source hash and inserting, preventing source changes between check and insert.
Same policy/fingerprint returns the original snapshot, actor, timestamp and hash.
History pages are bounded; detail is read-only with current staleness. Preview has
no writes. Read/write throttles are per process and actor (120/20 per minute);
a shared limiter is required before horizontal production scaling.

RLS allows only existing admins to read; clients cannot directly mutate any new
table or execute write RPCs. The server derives actor from validated JWT. No new
role, credential, account membership or public exposure is introduced. Snapshot
hashes establish integrity of stored assessment metadata, not external certification.
