# Reconciliation analytics policy

Policy `reconciliation-analytics-1.0.0` evaluates cases at the server's UTC
timestamp. The default reporting window covers the full retained case history.
The creation filters use an inclusive start and exclusive end with explicit
offsets. Other filters match the primary facility, current status, priority,
investigator, source finding type, and decision or verification outcome.

| Measure | Population |
| --- | --- |
| Open cases | Cases outside verified, closed distinct, and rejected |
| Awaiting review, application, or verification | Cases in proposed, approved, or applied respectively |
| Completion | Terminal cases divided by eligible cases |
| Rework | Cases with a revision request or multiple revisions divided by eligible cases |
| Median resolution | Median elapsed hours from creation to terminal event |
| Rejected proposals | Revisions with a rejected decision |
| Application failures | Recorded failures divided by recorded attempts |
| Overdue | Warning or critical unresolved cases divided by unresolved cases |

An empty denominator returns null. Retries of successful applications do not
create extra attempts. Transaction failures that roll back the attempt event
are outside the recorded attempt denominator.

Age is elapsed UTC seconds since case creation divided by 86,400. Assignment and
status transitions preserve the creation clock. Terminal cases are excluded
from escalation. Thresholds apply at the exact boundary.

| Priority | Warning | Critical |
| --- | ---: | ---: |
| P0 | 4 hours | 12 hours |
| P1 | 24 hours | 72 hours |
| P2 | 72 hours | 168 hours |
| P3 | 168 hours | 336 hours |

An explicit evaluation records each crossed threshold once per case, level and
policy. The current lifecycle has one episode per case. Acknowledgment is an
immutable separate record and does not close or reprioritize the case. Current
aging is calculated independently from historical alerts. This policy is for
internal demonstration.

Readiness flags unresolved P0 cases, unacknowledged critical escalations, and
critical applied corrections awaiting verification. The report also checks the
approved proposal against the application snapshots, the existing directory
audit, quality evaluation versions and map visibility, and retains Day 22 and
Day 23 consistency gates. Data beyond the bounded analytics capacity produces
an explicit API error rather than a truncated aggregate.
