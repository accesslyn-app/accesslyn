# University exam presentation

Allocate 15 minutes and rehearse with one community test account and two
authorized test administrators. Use the current commit in the evidence
manifest and a separate synthetic environment for writes.

| Minutes | Presentation | Expected evidence |
| --- | --- | --- |
| 0–2 | Explain mobility barriers, crowdsourced observations and the architecture below | Expo client, API authorization, Supabase/PostGIS and human decisions |
| 2–4 | Sign in, open the map and inspect a facility | Correct visibility, coordinates and published accessibility fields |
| 4–6 | Submit a ramp observation, switch to admin review and preview publication | Private report, explicit moderation and selected publication |
| 6–8 | Run ontology evaluation, inspect advisory worker and internal score | Deterministic rules, dry-run behavior and demo-1.0.0 |
| 8–11 | Edit a synthetic directory entry, inspect a duplicate and review a correction | Version check, evidence, independent approval, audited application and verification |
| 11–13 | Show frozen review evidence, remediation and readiness | Hashes, independent validation, provenance and pending owner gates |
| 13–15 | Explain access control and limits, then take questions | Private images, admin boundaries, reproducible fixtures and acceptance gaps |

```mermaid
flowchart LR
  U[Community and administrator] --> E[Expo web and Android]
  E --> A[Supabase Auth]
  E --> F[FastAPI authenticated routes]
  F --> P[PostgreSQL and PostGIS with RLS]
  F --> S[Private report images]
  F --> O[Ontology and advisory verification]
  O --> R[Administrator review]
  R --> P
```

```mermaid
erDiagram
  FACILITIES ||--o{ ACCESSIBILITY_REPORTS : receives
  ACCESSIBILITY_REPORTS ||--o{ REPORT_IMAGES : contains
  FACILITIES ||--o{ ACCESSIBILITY_SCORE_SNAPSHOTS : describes
  SCORING_REVIEW_BATCHES ||--o{ SCORING_REVIEW_ITEMS : includes
  SCORING_REVIEW_BATCHES ||--o| SCORING_REVIEW_EVIDENCE : finalizes
  FACILITIES ||--o{ FACILITY_QUALITY_FINDINGS : evaluates
  FACILITY_QUALITY_FINDINGS ||--o{ FACILITY_RECONCILIATION_CASES : investigates
  FACILITY_RECONCILIATION_CASES ||--o{ FACILITY_CORRECTION_PROPOSALS : revises
  FACILITY_CORRECTION_PROPOSALS ||--o| FACILITY_RECONCILIATION_DECISIONS : reviews
  FACILITY_RECONCILIATION_CASES ||--o{ FACILITY_RECONCILIATION_EVENTS : audits
```

Explain that observations and photos are inputs to an advisory workflow.
Ontology rules produce deterministic, versioned demonstration results.
The verification worker creates advisory evidence and has a dry-run path.
The existing scoring model is administrator-only and uses coverage and
provenance. Publication and facility corrections require explicit
authorized actions.

Use the [fixture inventory](EXAM_FIXTURE_MANIFEST.json) and
[setup instructions](EXAM_SETUP_AND_REPRODUCIBILITY.md) before the rehearsal.
Reset through the disposable runner and repeat. For a network failure,
open `backup.html` locally and step through the recorded automated
evidence. It presents the scenario sequence and pending owner decisions.
Live app screenshots and a signed-in screen recording require the owner
walkthroughs and are listed in the decision register.
