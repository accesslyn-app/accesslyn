# Facility reconciliation

Administrators open a case from a current open or acknowledged facility quality
finding. Each case records both evaluated facility versions and a priority.
There can be one active case per finding. The investigator is an existing
administrator. Assign yourself with **Use my profile ID**, or enter a teammate's
administrator profile ID.

| Stage | Action |
| --- | --- |
| Open | Assign an investigator. |
| Investigating | Compare both records, save evidence, and submit a correction. For distinct facilities, save evidence and close the case with a reason. |
| Proposed | A different administrator approves, rejects, or requests revision with a reason. |
| Needs revision | The assigned investigator submits a new revision. Earlier proposals and decisions remain available. |
| Approved | An administrator confirms and applies the specific revision. A public record requires public-change confirmation. |
| Applied | Compare the before and after records, enter verification notes, and run quality evaluation. |
| Verified | Inspect the new quality run, any replacement finding, and the remaining finding count. Use Integration acceptance for broader consistency warnings. |

Evidence records contain a type, reference identifier or title, explanation,
submitter, timestamp, and SHA-256 digest of the recorded type, reference, and
description. The digest covers those fields. Reference identifiers use letters,
digits, spaces, periods, underscores, colons, and hyphens. Keep private links,
photos, credentials, and personal information out of the evidence description.
The proposal event records the exact evidence IDs available for that revision.

Proposals can change name, address, description, category, latitude, and longitude.
The case and source versions are checked on the server. The API calls a service-only
transaction that invokes the existing audited `manage_facility` RPC. Application
uses the immutable proposal UUID as its operation key. Concurrent or retried
requests for that proposal return the same successful outcome, with one directory
write and one application event. A failed transaction rolls back the correction.
Any edit that would also normalize an unapproved field is rejected.

Verification compares the current directory record against the saved application
outcome and re-runs the existing directory quality policy against a current
fingerprint. Changes to either source record can require a fresh investigation.
The original finding stays in the audit history. New findings use the new versions.
The established integration consistency checks report cross-workflow warnings.

Distinct closure preserves both facility records. Duplicate candidates stay
advisory. Directory visibility, reports, publication, historical score snapshots,
and frozen review evidence are outside the correction allowlist.
