# Day 15 verification automation

The dry-run worker creates internal advisory assessments using the Day 14
evaluator. Moderation, publication, public features, and ratings are outside
the worker's write scope. The worker does not download photos or call AI.

## Configure and test

1. Apply migration `012_verification_jobs.sql`. Run
   `database/tests/day15_verification_jobs.sql` and the Day 14 SQL fixture.
2. Configure `SUPABASE_WORKER_KEY` in FastAPI's private environment for
   batch enqueue and Day 14 assessment saves.
3. Have the database administrator provision a dedicated PostgreSQL login
   that inherits only the migration's `accesslyn_verification_worker` role.
   The migration creates a NOLOGIN role. Grant the role with inheritance to
   the dedicated login, without administrator, role creation, or bypass-RLS
   privileges. Put the login's TLS PostgreSQL connection string in
   `VERIFICATION_WORKER_DSN` in the worker's private environment.
4. From the activated backend environment, install and run the worker.

   ```sh
   python -m pip install -r requirements-worker.txt
   python -m app.workers.verification_worker
   ```

5. In Expo, open **Admin Overview → Verification automation**. Enqueue a
   batch of eligible test reports, refresh, and open a completed job to
   inspect its linked assessment. Compare the source report and public feature
   before and after. Press Ctrl+C in the worker terminal to stop gracefully.

The worker is a separate process and only runs when explicitly started.
The admin screen reports database activity and configuration, without making
a liveness claim. No production scheduler is required.

## Queue behavior

The admin selects up to 25 pending or verified reports at a time, ordered by
latest report update and ID. The API fingerprints the Day 14 evidence using
the existing engine. Batches are rate-limited to one save per admin every five
seconds. Active jobs, completed fingerprints, and dead letters for the same
fingerprint are skipped. If evidence changes between enqueue and claim, the
worker records a stale job. Queue the report again to use its new evidence.

Each worker claims one job with a 120-second lease and a fresh token. The
worker polls every five seconds when idle, uses a 60-second assessment
deadline, and bounds database calls with PostgreSQL statement and lock
timeouts. A retryable failure or expired lease backs off for 10 or 20 seconds
before another attempt. The third failure goes to dead letter. An expired or
reclaimed token cannot settle a job. Completion and assessment linkage commit
in one transaction.

Inspect dead-letter errors in the monitor and correct the underlying cause.
A changed evidence fingerprint is eligible for a new job. Deliberate replay
of a dead letter with identical evidence requires a database operator.
Operational audit records contain job IDs, transitions, attempts, and
sanitized error codes. The 24-hour success rate counts terminal jobs only.

## Access boundaries

The admin API uses the signed-in administrator for reads and the backend key
for batch insertion. The separate worker login can invoke only claim,
claim-scoped evidence, and settlement functions for this workflow. It cannot
read private image tables directly or write report, publication, or rating
records. Keep both credentials out of Expo, source control, and shared logs.

## Day 16 reliability and recovery

Apply migration 013 before restarting the updated worker. Its settlement RPC
requires the instance UUID, claim token, and an unexpired lease. The previous
settlement RPC is internal. Completion and its audit event commit together.

The worker reports a heartbeat every 15 seconds by default. The dashboard
shows online below 45 seconds, stale from 45 seconds, and offline from 120
seconds or after a graceful stop. A new process gets a fresh UUID. Set
`VERIFICATION_WORKER_ENABLED=false` to disable the process and label it
disabled. The interval, thresholds, and assessment timeout can be set in the
backend environment. Leases stay at 120 seconds with three automatic attempts.

From **Admin Overview → Verification automation**, refresh the dashboard to
see heartbeat, ready jobs, expired leases, and 24-hour metrics. Open a job for
its paginated audit history. For an original dead-letter job, enter a reason
and confirm one recovery. The original is retained and linked to its replacement.
Recovery recalculates the fingerprint and reuses an equivalent saved
assessment if available. The 24-hour recovery success metric divides completed
jobs by completed plus dead-letter jobs. Average duration uses the original
start time through completion, including any backoff during that interval.

Run `database/tests/day16_worker_reliability.sql` for rollback verification
of fencing, heartbeat permissions, recovery linkage, and advisory-only writes.
