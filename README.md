# Accesslyn

[Open the public app](https://accesslyn.vercel.app)

### Crowdsourced accessibility mapping for medical facilities in Yerevan

Accesslyn helps people find medical facilities and understand the accessibility
of their entrances and infrastructure. Community members contribute structured
observations and photographs. Administrators review the evidence, publish
approved information, and maintain a traceable facility directory.

The project brings together geospatial discovery, secure reporting, accessibility
knowledge engineering, advisory analysis, and human review in a shared web and
Android application.

## Built together over 30 days

Accesslyn began as a collaborative, 30-day Computer Science university project.
Our team developed the application, API, database, accessibility knowledge model,
review workflows, tests, and technical documentation together. The timeline below
summarizes the original 30-day development cycle; current capabilities also
include subsequent product improvements.

**The web app is publicly deployed.** Open
[Accesslyn](https://accesslyn.vercel.app) in your browser to explore the application.

## What Accesslyn provides

- **Facility discovery** through an interactive map with a full-screen view,
  directory, location filters, and detailed medical facility profiles.
- **Personal accounts** with secure sign-in, email confirmation, password
  recovery, account settings, editable profiles, and optional private avatars.
- **Community reporting** with structured accessibility observations, private
  photographs, validation, and submission history.
- **Administrator review** with moderation, controlled publication, audit trails,
  and evidence provenance.
- **Accessibility knowledge** through an RDF ontology and a versioned rule catalog.
- **Advisory verification** with assessment history, a durable job queue,
  worker monitoring, retries, and recovery controls.
- **Internal accessibility scoring** with evidence coverage, explanations,
  immutable snapshots, and quality review.
- **Directory quality management** with duplicate investigation, proposed
  corrections, independent approval, and post-change verification.
- **Operational readiness** through remediation, aging, advisory escalation,
  consistency checks, and reproducible demonstration evidence.

## Technology

| Layer | Technologies |
| --- | --- |
| Web and Android | React Native, Expo SDK 58, TypeScript, Expo Router |
| API | Python 3.14, FastAPI, Pydantic, Uvicorn |
| Data and geospatial queries | PostgreSQL, PostGIS, Supabase |
| Identity and evidence storage | Supabase Auth, private Supabase Storage |
| Knowledge engineering | RDF, Turtle, RDFLib, versioned accessibility rules |
| Advisory photo analysis | Provider interface with a local demonstration mock |
| Verification | Pytest, Jest, React Native Testing Library, isolated SQL fixtures |
| Quality checks | Ruff, TypeScript, Expo lint, web and Android exports |

## The 30-day development timeline

| Day | Focus | Team accomplishments |
| --- | --- | --- |
| 1 | Project foundation | Established the repository, application structure, development environment, and initial project organization. |
| 2 | Database and security | Created the PostGIS-enabled schema, authentication profiles, access policies, private image storage, and database security checks. |
| 3 | Authentication | Implemented registration, sign-in, email confirmation, password recovery, session restoration, and protected routes. |
| 4 | Navigation and profiles | Built community and administrator navigation, account profiles, and shared application layouts. |
| 5 | Backend integration | Connected Expo to FastAPI health, identity, profile, and administrator endpoints with authenticated requests. |
| 6 | Interactive map | Introduced the Yerevan map experience across web and Android. |
| 7 | Geospatial facility discovery | Connected facility locations to Supabase/PostGIS, including radius searches, viewport queries, and GeoJSON responses. |
| 8 | Facility directory and details | Added facility browsing, detailed profiles, and published accessibility information. |
| 9 | Community reports | Built structured report submission, private photo attachments, validation, and personal report history. |
| 10 | Moderation | Connected the administrator dashboard to report review, private evidence, controlled decisions, and audit history. |
| 11 | Controlled publication | Added explicit publication of approved accessibility fields with provenance and publication history. |
| 12 | Accessibility ontology | Introduced the ontology, versioned rules, and administrator evaluation of published evidence. |
| 13 | Advisory photo analysis | Implemented a private analysis queue and validated advisory findings using a local demonstration provider. |
| 14 | Verification assessments | Added saved advisory assessments, source references, assessment history, and stale-result indicators. |
| 15 | Verification queue | Built the dry-run verification worker, durable jobs, retries, and administrator monitoring. |
| 16 | Worker reliability | Added heartbeats, execution history, operational metrics, and recovery for failed jobs. |
| 17 | Workflow validation | Reviewed the integrated verification workflow using the manual checklist and recorded the reported outcome. |
| 18 | Internal scoring | Implemented the versioned demonstration scoring model, evidence coverage, immutable snapshots, and administrator history. |
| 19 | Scoring explanations | Added category inclusion explanations, stable reason codes, and synthetic scoring validation. |
| 20 | Scoring quality review | Built review batches, assignments, feedback revisions, quality metrics, and frozen evidence manifests. |
| 21 | Remediation | Added cases linked to finalized reviews, assigned ownership, resolution evidence, independent validation, and lifecycle metrics. |
| 22 | Analytics and readiness | Added remediation aging, escalation acknowledgments, and immutable internal readiness assessments. |
| 23 | Facility management and integration | Connected audited facility creation and editing, public-change confirmation, version protection, retry handling, consistency checks, and consolidated readiness. |
| 24 | Facility data quality | Added explainable quality findings, duplicate comparison, reviewed decisions, and version-aware re-evaluation. |
| 25 | Controlled reconciliation | Built evidence-backed correction proposals, independent review, confirmed application through the facility RPC, and verification history. |
| 26 | Reconciliation analytics | Added throughput metrics, case aging, advisory escalation, post-correction consistency checks, and demonstration readiness reports. |
| 27 | Demonstration rehearsal | Created reproducible synthetic rehearsals, measured local performance, tested failure recovery and concurrency, and documented acceptance gaps. |
| 28 | Demonstration hardening | Improved validation and conflict guidance, prepared the university presentation guide and owner walkthrough checklist, and assessed hosting requirements. |
| 29 | Exam candidate packaging | Produced clean setup tooling, versioned fixtures, diagrams, an exam script, backup evidence, and a package with SHA-256 integrity checks. |
| 30 | Final design and project handoff | Unified the application around a responsive blue-and-violet design, consistent cards, navigation, accessible controls, and a professional project handoff. |

## Architecture and review model

The Expo application authenticates users through Supabase Auth and sends
authenticated requests to FastAPI. The API applies role checks and uses
PostgreSQL/PostGIS queries and controlled database functions. Row-level security
restricts access to private records, while Supabase Storage holds report images.

Community reports move through administrator review and explicit publication.
Facility corrections follow a separate proposal, independent review,
application, and verification workflow. Historical evidence and audit records
support investigation and reproducibility.

The photo-analysis provider currently returns local demonstration findings.
The verification worker supports advisory dry-run operation. Accessibility
scoring uses the internal model `demo-1.0.0` and remains administrator-only.
These capabilities support the university demonstration and require human review.

## Repository structure

```text
accesslyn/
├── mobile/       Web and Android application
├── backend/      FastAPI, ontology, analysis, scoring, and workers
├── database/     Migrations, seeds, and isolated SQL checks
├── scripts/exam/ Clean setup, backup video, and evidence packaging tools
└── docs/         Architecture, protocols, acceptance, and demonstration guides
```

## Public access and hosting

| Service | Public address |
| --- | --- |
| Web application | [accesslyn.vercel.app](https://accesslyn.vercel.app) |
| API health check | [accesslyn-api.vercel.app/health](https://accesslyn-api.vercel.app/health) |

The Expo website and Python API are deployed as separate Vercel projects.
Supabase provides authentication, PostgreSQL/PostGIS data, and private image
storage. The hosted website runs independently of the development computer.

Community members can create an account, confirm their email, browse facilities,
and submit accessibility observations. Administrator tools require an authorized
administrator account. Verification jobs run on demand from the automation panel.

Production configuration and authentication redirects are described in the
[Vercel deployment guide](docs/vercel-deployment.md). Server credentials stay in
private hosting environment settings and are excluded from the repository and
public client builds. Availability and capacity depend on the hosting providers'
service limits.

## Validation and scope

The project includes backend and application tests, TypeScript and lint checks,
web and Android build validation, and isolated database security rehearsals.
Test coverage includes authentication, role-based access, private evidence,
moderation, publication, scoring, reconciliation, and failure recovery.

The archived Day 29 exam package records its original test results, synthetic
fixtures, performance rehearsals, and integrity checks. Historical release
candidate evidence is available in the
[candidate manifest](docs/exam/EXAM_RELEASE_CANDIDATE_MANIFEST.md).

Facility accessibility information is based on reviewed observations. Advisory
analysis and internal demonstration scores support human review and do not
replace an on-site accessibility assessment. The web release is publicly hosted;
the repository also contains the Expo Android application.

## Project documentation

| Resource | Purpose |
| --- | --- |
| [Development handoff](docs/DEVELOPMENT_HANDOFF.md) | Implementation history and continuation instructions |
| [API documentation](docs/api.md) | Authenticated endpoints and workflow contracts |
| [Database documentation](docs/database.md) | Schema, migrations, and access controls |
| [Demonstration script](docs/exam/UNIVERSITY_EXAM_DEMO_SCRIPT.md) | Timed exam presentation, architecture, and database overview |
| [Fixture inventory](docs/exam/EXAM_FIXTURE_MANIFEST.json) | Synthetic examples and repeatable reset sources |
| [Candidate manifest](docs/exam/EXAM_RELEASE_CANDIDATE_MANIFEST.md) | Version, evidence, integrity, and acceptance status |
| [Owner walkthrough register](docs/acceptance/DAY28_OWNER_WALKTHROUGH_ACCEPTANCE.md) | Workflow testing and explicit acceptance decisions |
| [Production deployment](docs/vercel-deployment.md) | Vercel hosting, environment settings, authentication redirects, and verification |
| [Developer and exam setup](docs/exam/EXAM_SETUP_AND_REPRODUCIBILITY.md) | Optional development setup and reproducible demonstration checks |

## Teamwork

The project team consists of **Arman Nazaryan** and **Mariam Tonoyan**.

Accesslyn is a collaborative Computer Science university project. Our team
jointly developed its requirements, application, backend, database, knowledge
model, review processes, tests, and documentation. The daily milestones describe
the progress of the project as a whole.
