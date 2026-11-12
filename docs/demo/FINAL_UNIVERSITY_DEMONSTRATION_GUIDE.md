# Final university demonstration guide

Plan for approximately 15 minutes. These times are presentation estimates.
Use a synthetic Supabase test environment with one community account and two
existing test administrators. Use a separate browser profile for each role.
Start FastAPI and Expo using [local setup](../deployment.md), verify
`/health`, and confirm the web/API origins and Expo Go connection. Use
authorized synthetic records for all writes and keep credentials private.

| Minutes | Demonstration | Expected output |
| --- | --- | --- |
| 0–2 | W01–W02. Sign in, open the map, and open one facility | Restored session, visible facilities and readable details |
| 2–4 | W03. Demonstrate required fields, submit a ramp report, open history | One private pending report |
| 4–6 | W04–W05. Review with an admin, preview publication, confirm allowed fields | Audited decision and selected public fields |
| 6–8 | W06–W08. Show ontology result, dry-run status, score and review provenance | Deterministic rules, `demo-1.0.0` and frozen evidence hash |
| 8–10 | W09–W11. Show independent remediation validation, versioned edit and duplicate investigation | Conflict protection and traceable advisory findings |
| 10–13 | W12–W13. Compare a proposal, switch admins for review, apply, verify and acknowledge a seeded alert | Separate approval/application, audit and quality history |
| 13–15 | W14–W15. Open readiness, save and reopen a report, and discuss pending gates | Immutable readiness report with owner blockers |

Before the presentation, run the [Day 27 isolated rehearsal](END_TO_END_DEMONSTRATION_SCRIPT.md)
twice with fresh fixtures. It resets its own database at exit. A signed-in
walkthrough needs a separate Auth/Storage-enabled test environment. Snapshot
that environment before the walkthrough and restore the synthetic snapshot
between repeats. Do not change real facilities or real user records.

If the backend or device connection is unavailable, switch to the static
[rehearsal manifest](../../backend/tests/integration/scenarios/demo-rehearsal-1.0.0.json),
[measured results](../performance/DAY27_PERFORMANCE_RELIABILITY.md), and
[owner decision record](../acceptance/DAY28_OWNER_WALKTHROUGH_ACCEPTANCE.md).
Walk through the R01–R18 outcomes in order and explain the remaining gates.
Use the local sign-in preview only if available. The static fallback contains
synthetic evidence and works without the app or a network connection.
