# Accesslyn

Accesslyn is an AI-powered crowdsourced accessibility mapping
application focused on medical facilities in Yerevan, Armenia.

## Project Overview

The application helps users discover accessible medical facilities,
submit infrastructure reports, and view accessibility ratings.

## Main Features

- Interactive accessibility map
- User registration and authentication
- User and administrator roles
- Medical facility information
- Crowdsourced accessibility reports
- Photo uploads
- AI-assisted report analysis
- Accessibility ontology validation
- Automated report verification
- Accessibility scoring

## Technology Stack

### Mobile
- React Native
- Expo
- TypeScript
- Expo Router

### Backend
- Python
- FastAPI

### Database
- PostgreSQL
- PostGIS
- Supabase

### Artificial Intelligence
- OpenAI API

### Knowledge Engineering
- RDF
- SHACL
- RDFLib

## Project Structure

- mobile/ - Mobile application
- backend/ - Backend API and AI processing
- database/ - Database migrations and seed data
- docs/ - Technical documentation

## Development Status

Day 1: Initial project setup.

Day 2: Supabase/PostGIS database, core tables, authentication profiles,
access policies, private report-image Storage and database security tests.
See [database documentation](docs/database.md) and the
[Day 2 checklist](docs/day2-checklist.md).

Day 3: Expo authentication with Supabase, email confirmation and recovery,
session restoration, and protected community and administrator screens.
See the [Day 3 setup and acceptance checklist](docs/day3-authentication.md).

Day 4: Community and administrator navigation, account profiles, and screen
layouts for upcoming features. See the [navigation guide](docs/navigation.md).

Day 5: FastAPI health, identity, profile, and administrator status endpoints,
with authenticated Expo requests. See the [backend setup](backend/README.md).

Day 6: Interactive map of Yerevan on web and Android.
See the [map setup and testing guide](docs/map.md).

Day 7: Real Supabase/PostGIS facility markers, radius and viewport queries, and
GeoJSON. See the [facility API](docs/facilities-api.md) and [data sources](docs/data-sources.md).

Day 8: Facility directory and details with read-only accessibility information.

Day 9: Accessibility reports, private photo attachments, and report history.
See the [reporting guide](docs/reporting.md).

Day 10: Live admin dashboard, report review, private evidence, and audit trail.
See the [moderation guide](docs/moderation.md).

Day 11: Administrator-controlled accessibility publication and audit history.
See the [publication guide](docs/publication.md).

Day 12 adds an accessibility ontology, a versioned rule catalog, and
read-only administrator evaluation. See the [ontology guide](docs/ontology.md).

Day 13 adds an administrator-only photo analysis queue and advisory findings
using a local mock. See the [evidence analysis guide](docs/ai.md).

Day 14 adds advisory verification assessments, saved history, and stale-result
indicators for administrators. [Assessment setup and testing](docs/verification.md)

Day 15 adds a dry-run verification worker, a durable job queue with retry
recovery, and an administrator monitoring screen. [Worker setup and testing](docs/verification-worker.md)

Day 16 adds worker heartbeats, execution history, operational metrics, and
admin recovery for dead-letter jobs. [Worker operations guide](docs/verification-worker.md#day-16-reliability-and-recovery)

Day 18 adds versioned internal demonstration scoring, separate evidence coverage,
immutable snapshots, and administrator history. [Scoring model and testing](docs/scoring/SCORING_MODEL.md)

Day 19 adds category inclusion explanations, stable reason codes, and synthetic
scoring validation. [Validation report](docs/acceptance/DAY19_SCORING_VALIDATION.md)

Day 20 adds administrator scoring-quality review batches, assignments, feedback
revisions, quality metrics, and frozen validation evidence. [Review protocol](docs/scoring/SCORING_REVIEW_PROTOCOL.md)

Day 21 adds controlled remediation cases linked to finalized reviews, ownership,
resolution evidence, independent validation and workflow metrics. [Remediation protocol](docs/remediation/REMEDIATION_PROTOCOL.md)

Share the [development handoff](docs/DEVELOPMENT_HANDOFF.md) with your teammate.

## Team

Two Computer Science students.

## University Project

Accessible Crowdsourced Accessibility Infrastructure Map.
Day 22 adds administrator [remediation analytics](docs/remediation/ESCALATION_POLICY.md),
UTC aging/escalation acknowledgments and [internal readiness](docs/readiness/INTERNAL_READINESS_POLICY.md)
with immutable assessment history. Apply migration 017 after 016; no new secrets.
[Day 22 checks and owner testing](docs/acceptance/DAY22_ANALYTICS_READINESS_ACCEPTANCE.md).
Day 21 owner testing confirmed; Day 20 acceptance remains pending. Deployment/public scoring deferred.

The [interface refresh](docs/INTERFACE_DESIGN.md) improves shared forms, controls, navigation and reduced-motion-aware transitions.

Day 23 connects [facility management](docs/FACILITY_MANAGEMENT.md): admin create/edit,
coordinates, hidden drafts, reviewed directory visibility, conflict protection and audit.
Migration 018 follows 017. Directory verification is separate from accessibility evidence.

Day 24 adds admin [facility data quality](docs/facilities/FACILITY_DATA_QUALITY_POLICY.md),
duplicate comparison, reviewed dismissal and version-aware re-evaluation. Migration 019
follows 018. Quality actions never merge facilities or change directory visibility.

The original Day 23 catch-up adds integration acceptance and consolidated readiness. Apply migration 020 after 019. See the [scenario protocol](docs/acceptance/INTEGRATION_SCENARIO_PROTOCOL.md) for local execution and the six isolated database scenarios.

Day 25: Administrator facility reconciliation with evidence-backed revisions,
independent approval, audited directory corrections, and quality re-evaluation.
See the [workflow](docs/facilities/RECONCILIATION_PROTOCOL.md) and
[acceptance checks](docs/acceptance/DAY25_RECONCILIATION_ACCEPTANCE.md).

Day 26 adds reconciliation analytics, advisory escalation, correction consistency,
and internal demonstration readiness. See the
[analytics policy](docs/reconciliation/RECONCILIATION_ANALYTICS_POLICY.md) and
[acceptance checks](docs/acceptance/DAY26_RECONCILIATION_READINESS_ACCEPTANCE.md).

Day 27 adds a repeatable [demonstration rehearsal](docs/demo/END_TO_END_DEMONSTRATION_SCRIPT.md),
[local performance measurements](docs/performance/DAY27_PERFORMANCE_RELIABILITY.md)
and an [internal readiness decision](docs/acceptance/DAY27_REHEARSAL_ACCEPTANCE.md).

Day 28 adds the [university demonstration guide](docs/demo/FINAL_UNIVERSITY_DEMONSTRATION_GUIDE.md),
[owner walkthrough register](docs/acceptance/DAY28_OWNER_WALKTHROUGH_ACCEPTANCE.md)
and [deployment-readiness assessment](docs/deployment/DEPLOYMENT_READINESS_ASSESSMENT.md).

Day 29 provides the [exam setup guide](docs/exam/EXAM_SETUP_AND_REPRODUCIBILITY.md),
[15-minute demonstration](docs/exam/UNIVERSITY_EXAM_DEMO_SCRIPT.md), and
[release candidate manifest](docs/exam/EXAM_RELEASE_CANDIDATE_MANIFEST.md).
The [internal decision](docs/acceptance/DAY29_RELEASE_CANDIDATE_DECISION.md)
records the pending owner acceptance gates.
