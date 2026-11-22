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

## A collaborative project: 30-day foundation and continued improvements

Our team organized Accesslyn around a 30-day development cycle, progressing from
the initial architecture to an integrated university demonstration candidate.
We developed the application, database, review workflows, validation tools, and
technical documentation as one coordinated project. Improvements after the initial
cycle continue with sequential day numbers; the first improvement day is Day 31.

The application implementation and exam package are complete. The public web
app and API are deployed on Vercel Hobby. Final owner acceptance remains part
of the delivery handoff.

## What Accesslyn provides

- **Facility discovery** through a map, directory, location filters, and detailed
  medical facility profiles.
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

## Day-by-day development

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
| 23 | Facility management and integration | Connected audited facility creation and editing, public-change confirmation, version protection, and retry handling. Completed the original integration checklist through a later catch-up covering consistency and consolidated readiness. |
| 24 | Facility data quality | Added explainable quality findings, duplicate comparison, reviewed decisions, and version-aware re-evaluation. |
| 25 | Controlled reconciliation | Built evidence-backed correction proposals, independent review, confirmed application through the facility RPC, and verification history. |
| 26 | Reconciliation analytics | Added throughput metrics, case aging, advisory escalation, post-correction consistency checks, and demonstration readiness reports. |
| 27 | Demonstration rehearsal | Created reproducible synthetic rehearsals, measured local performance, tested failure recovery and concurrency, and documented acceptance gaps. |
| 28 | Demonstration hardening | Improved validation and conflict guidance, prepared the university presentation guide, recorded owner walkthroughs, and assessed future deployment requirements. |
| 29 | Exam candidate packaging | Produced clean setup tooling, versioned fixtures, diagrams, an exam script, backup evidence, and a package with SHA-256 integrity checks. |
| 30 | Final design and delivery preparation | Unified the application around a responsive blue-and-violet design, consistent cards, navigation, accessible controls, and a professional project handoff. Deployment and final acceptance follow. |
| 31 | Profile improvements | Added optional private profile photos with initials fallback, editable names and short bios, real report contribution counts, membership dates, and responsive community/admin profile panels. Added owner-only storage rules, upload validation, conflict handling, and profile tests. |
| 32 | Account settings | Added a shared account settings panel with current-password verification, password changes, reset emails, reviewed email-change requests and confirmation guidance, device sign-out, and clear success/error states. Added service, screen, and protected-navigation tests. |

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

## Public hosting

The public app is live at **https://accesslyn.vercel.app**. Its API is hosted at
**https://accesslyn-api.vercel.app**.

Both projects use Vercel Hobby: one project for the Expo website and
one for the Python API, with Supabase for authentication, data, and photographs.
Verification jobs run on demand from the administrator's automation panel;
a paid permanent worker is not required. Photos are limited to 4 MB to fit the
free function upload limit. Availability is subject to the providers' free quotas.

Follow the [Vercel deployment guide](docs/vercel-deployment.md) for environment
settings, authentication redirects, and final verification. The optional
[Render guide](docs/render-deployment.md) describes a paid continuous-worker setup.

## Local setup

Use Python 3.14, Node.js 22, and npm. The isolated database rehearsal uses
PostgreSQL 18 and PostGIS 3.6. Configure the backend and app from their
`.env.example` files using an authorized Supabase environment.

```bash
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements-dev.txt
cd mobile
npm ci
```

For a managed preview that restarts both services, run from the repository root:

```bash
python3 scripts/local-preview.py start
python3 scripts/local-preview.py status
```

Open `http://localhost:8108`. On a Linux desktop, run
`python3 scripts/local-preview.py install-autostart` to start it at sign-in.
See [local preview management](docs/deployment.md#managed-local-preview-recommended)
for logs, stop controls, phone access, and the foreground alternative for
restricted terminals. The computer must remain awake until production deployment.

For manual startup, start the backend from `backend/`.

```bash
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Start Expo from `mobile/`.

```bash
npm start -- --port 8082
```

Use the computer's LAN address for the API when testing on a physical phone.
Configure the backend CORS origins and Supabase Auth redirects for the
demonstration environment. Keep private environment files and server credentials
outside Git and client builds.

The setup guide includes environment variables, clean installation, startup
checks, troubleshooting, and fixture reset instructions. [Exam setup and reproducibility](docs/exam/EXAM_SETUP_AND_REPRODUCIBILITY.md)

## Verification and current status

The Day 29 evidence records **355 passing backend tests and 91 passing app tests**.
Two fresh source copies completed independent installations and passed the
suites on the same Ubuntu toolchain. Web and Android exports, repeated isolated
database rehearsals, concurrency checks, and archive integrity verification
also passed.

All 15 owner walkthroughs remain pending. Signed-in web and physical Android
acceptance, live workflow screenshots, and final delivery confirmation are
tracked in the acceptance records. The backup presentation covers recorded
automated evidence. Final internal acceptance remains blocked by those owner
gates, and public deployment remains deferred. [Candidate decision](docs/acceptance/DAY29_RELEASE_CANDIDATE_DECISION.md)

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
| [Deployment assessment](docs/deployment/DEPLOYMENT_READINESS_ASSESSMENT.md) | Hosting, configuration, security, backup, and rollback requirements |

## Teamwork

Accesslyn is a collaborative Computer Science university project. Our team
jointly developed its requirements, application, backend, database, knowledge
model, review processes, tests, and documentation. The daily milestones describe
the progress of the project as a whole.
