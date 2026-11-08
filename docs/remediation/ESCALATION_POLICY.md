# Internal escalation policy

Version `remediation-policy-1.0.0`. Internal demonstration defaults, changed only
through reviewed version-controlled code and migration; no UI policy editor.

| Priority | Warning | Critical |
| --- | --- | --- |
| P0 | 4 hours | 12 hours |
| P1 | 24 hours | 72 hours |
| P2 | 72 hours | 168 hours |
| P3 | 168 hours | 336 hours |

Age is max(0, UTC evaluation timestamp minus creation timestamp) in elapsed hours;
days are hours / 24. Equality reaches the threshold. Resolved/dismissed cases are
not_applicable. All other states, including ready_for_validation, continue aging.
Owner, priority and lifecycle changes never reset total age. State age uses the
last actual status transition, not updated_at or priority/assignment events.
Buckets are under_1d, 1_3d, 3_7d and 7d_plus with inclusive lower bounds.

The initial escalation cycle is `initial`; after reopening it is the latest
reopening event UUID. Reopening permits a new warning/critical event while keeping
the original total-age clock. The explicit admin evaluation action records every
crossed threshold, warning and critical, once per case/policy/level/cycle. GET
analytics and readiness preview never record events. No background scheduling,
notifications, owner assignment, priority change or automatic resolution occurs.

Acknowledgments are separate append-only rows, unique per escalation event. The
admin supplies a reason and confirmation. Retries return the original acknowledgment;
they cannot replace its actor/reason. SQL serializes Day 22 writes and audits new
rows in the same transaction. Current critical escalation remains a readiness
blocker until its cycle's critical event is acknowledged, including an unrecorded
crossing. Acknowledgment neither resolves a case nor pauses aging.

Analytics use the all-time current case population, with no calendar reporting
window. Dashboard metrics are global; queue filters affect only queue rows.
Overdue means warning or critical, denominator all nonterminal cases. Resolution
excludes dismissed cases from its denominator. Reopen counts distinct rejected
cases / distinct submitted cases, including resolved cases. Mean resolution hours
uses created_at through the last resolved transition for currently resolved cases;
its sample count and missing-history count are explicit. Empty rates/durations
are null, displayed Unavailable. Queue filters: priority, status, owner UUID and
minimum total age hours; pages 1–50 rows with bounded offset through 10000.

Current policy thresholds are duplicated in deterministic Python and SQL recording
logic; boundary fixtures cover Python and live SQL crossing tests cover recording.
Changing policy requires a new version plus synchronized logic/tests, preserving
historical events. No arbitrary client-supplied evaluation time is accepted.
