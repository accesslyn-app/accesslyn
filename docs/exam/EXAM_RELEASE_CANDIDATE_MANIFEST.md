# Exam release candidate manifest

Internal version `accesslyn-exam-rc1` uses migrations 001–022 and scoring model
`demo-1.0.0`. The runtime under test is the Day 28 baseline
`99f1f4c00b13c7af6aba644ac6c5813f74e5078b`, including PR #27.
Day 29 changes add reproducibility and evidence tooling to that source.
The generated `manifest.json` records the exact packaged Git commit.
Build after committing the evidence updates and verify the checksums.

| Gate | Status |
| --- | --- |
| Backend baseline | 355 tests passed |
| App baseline | 91 tests, TypeScript and Expo lint passed |
| Web and Android export | Passed |
| Isolated rehearsal | Two fresh clusters passed, with equivalent outcomes |
| R01–R18 automated evidence | Passed component and integration checks |
| W01–W15 owner decisions | Pending |
| Final internal acceptance | Blocked |
| Deployment authorization | Pending separate owner decision |

The machine-readable fixture inventory is `EXAM_FIXTURE_MANIFEST.json`.
The evidence results file records runtime versions, clean setup outcomes and
the current live-service limitation. Test logs are packaged with hashes.
The package generator emits a SHA-256 for each file, the manifest and the
archive. Verify the archive before sharing with a teammate or examiner.
The archive includes a nested source archive from the exact packaged Git
commit, plus the supporting evidence and optional backup video.

The local backup video presents the 18 recorded synthetic scenario outcomes.
It is an evidence presentation. Live application screenshots and signed-in
screen capture are pending the owner walkthrough. Regenerate it with the
script and optional development package `imageio-ffmpeg==0.6.0` in the
backend environment, using the documented DejaVu font on Linux.

Supabase was initially INACTIVE on 2026-11-22 and was resumed to ACTIVE_HEALTHY.
A live read-only probe then verified migration 022, three sampled RLS tables,
private report-image Storage and revoked direct facility updates. Local isolated
PostgreSQL/PostGIS checks passed.

The tested local baseline maps to GitHub main e059a3161ef874408eec2805e17904e907f89216
with matching source content.
