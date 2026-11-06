# Day 13 evidence analysis

Administrators can request an advisory analysis for one attached report
photo at a time. Expo shows each job's source photo, status, model and prompt
version, timestamps, and any validated findings beside the private evidence.
Moderation and controlled publication continue through their own workflows.

## Enable the mock workflow

1. Apply database migration `010_ai_analysis.sql`.
2. In the backend's untracked `.env`, set `AI_EVIDENCE_ENABLED=true` and
   `SUPABASE_WORKER_KEY` to an existing server-side Supabase secret for this
   project. The worker uses the secret for private storage and queue operations.
   Keep it out of Expo, logs, Git, and shared handoffs.
3. Restart FastAPI. The mock worker starts with the API and uses
   `AI_EVIDENCE_TIMEOUT` (default 15 seconds, maximum 30).
4. On web or Android, sign in as an administrator and open **Review reports**.
   Open a test report with an attached photo and choose **Analyze photo 1**.
   The analysis panel refreshes while the job runs. It should show a
   completed demonstration finding with uncertainty and limitations. Verify
   that the original image and report status are still available.

The bundled provider is `accesslyn-mock` version 1, with contract
`evidence-v1`. It returns a fixed demonstration result and performs no
recognition. It makes no external inference request and incurs no model
charges. Any future external provider requires an authorized consent flow,
documented retention and training terms, and an explicit rollout.

## Processing and privacy

- Each job stores one photo ID, its report ID, the requesting admin, job state,
  and validated findings. Existing admin authentication and RLS control reads.
  The client cannot insert jobs directly or change their status and findings.
- The worker claims jobs using a 90-second lease and atomic row locking. The
  queue survives a restart. A transient failure or expired lease can retry
  once. An expired attempt cannot overwrite a later attempt's result.
- Only one active job per photo is allowed. An administrator can request a
  separate new job after a previous job finishes or fails.
- The worker verifies the report/photo relation and scoped storage path. It
  streams at most 5 MiB, checks decoded JPEG, PNG, or WebP, rejects animated
  or oversized photos, and re-encodes sanitized pixels as JPEG.
- The provider receives only the sanitized pixels. The schema accepts six
  ontology feature types, visual presence, optional uncalibrated confidence,
  and predefined limitation codes. The UI renders observation text from
  those codes. Free-form model text and inferred measurements are excluded.
  Every finding requires human review. “Not visible” refers only to the photo.
- Results are stored without source image bytes or signed URLs. Deleting a
  report or its image record deletes associated jobs. Job history is otherwise
  retained while the source exists. No public facility endpoint returns it.

## Verification

Run backend pytest and Ruff, app TypeScript, lint, Jest, and the web and
Android exports. Run `database/tests/day13_ai_analysis.sql` as PostgreSQL
admin after migration 010. It verifies job access, retries, and isolation
from moderation and publication with rolled-back synthetic data.
