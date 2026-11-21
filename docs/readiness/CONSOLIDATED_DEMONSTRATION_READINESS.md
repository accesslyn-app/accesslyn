# Consolidated demonstration readiness

Admin Overview opens the integration acceptance dashboard. Preview evaluates directory visibility, publication and scoring provenance, review hashes, remediation bindings, escalation episodes, quality staleness and access controls. It uses the existing Day 22 readiness calculation and adds integration scenario status and Day 22 owner acceptance to the consolidated gates.

The outcome remains blocked while Day 20 or Day 22 owner acceptance is pending or required scenarios are blocked. Day 21 and the facility-management Day 23 acceptance were recorded separately.

Saved reports preserve source and input fingerprints, scenario evidence, findings, blockers and provenance. The database hashes the canonical UTF-8 manifest with SHA-256. Historical reports are read-only and show source changes. The report confers no deployment or public scoring permission.

## Day 26 assessment

The **Demonstration readiness** workspace runs policy
`demonstration-readiness-1.1.0` and reuses the Day 22 and Day 23 assessment.
It includes reconciliation age, approved-correction provenance, audit and
quality evidence, prior isolated scenario outcomes, and the pending Day 25
owner gate. Saved reports include a canonical SHA-256 and a stale-input
indicator. Earlier policy 1.0.0 reports remain in Integration acceptance.

## Day 27 internal decision

The [Day 27 assessment](../acceptance/DAY27_REHEARSAL_ACCEPTANCE.md) records
automated rehearsal and reliability evidence. Internal release readiness
remains blocked by the pending signed-in web and Android owner walkthroughs.

## Day 28 owner acceptance

The [Day 28 walkthrough record](../acceptance/DAY28_OWNER_WALKTHROUGH_ACCEPTANCE.md)
tracks W01–W15. Internal readiness remains blocked by pending owner acceptance.
The [deployment assessment](../deployment/DEPLOYMENT_READINESS_ASSESSMENT.md)
documents the remaining staging and approval requirements.

## Day 29 candidate decision

The [Day 29 decision](../acceptance/DAY29_RELEASE_CANDIDATE_DECISION.md)
packages the technical evidence while final internal acceptance remains
blocked by W01–W15. The [candidate manifest](../exam/EXAM_RELEASE_CANDIDATE_MANIFEST.md)
identifies the tested runtime and exact packaged source commit.
