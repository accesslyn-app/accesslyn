import { authenticatedGet, authenticatedRequest } from "./apiClient";

export const queueStates = ["queued", "running", "completed", "failed", "dead_letter"] as const;
type QueueState = typeof queueStates[number];
export const stateLabels: Record<QueueState, string> = {
  queued: "Queued", running: "Running", completed: "Completed", failed: "Failed", dead_letter: "Dead letter",
};

export type Job = {
  id: string; report_id: string; status: QueueState; attempt_count: number; max_attempts: number;
  retry_of_job_id: string | null;
  assessment_id: string | null; error_code: string | null; available_at: string;
  created_at: string; started_at: string | null; completed_at: string | null;
};

type Summary = Record<QueueState, number> & {
  health: "online" | "offline" | "stale" | "disabled"; last_heartbeat_at: string | null; active_workers: number;
  execution_mode?: "continuous" | "on_demand";
  enqueue_configured: boolean; last_completed_at: string | null; success_rate_24h: number | null;
};

const jobs = "/api/v1/admin/verification-jobs";

export async function loadAutomation(offset: number, signal: AbortSignal) {
  const [summary, page, metrics] = await Promise.all([
    authenticatedGet<Summary>("/api/v1/admin/verification-worker/status", signal),
    authenticatedGet<{ data: Job[] }>(`${jobs}?limit=20&offset=${offset}`, signal),
    authenticatedGet<{
      ready: number; stale_leases: number; average_duration_seconds: number | null; terminal_success_rate: number | null;
    }>("/api/v1/admin/verification-worker/metrics?window_hours=24", signal),
  ]);
  return { summary, metrics, jobs: page.data };
}

export function loadVerificationJob(id: string, signal: AbortSignal) {
  return authenticatedGet<Job>(`${jobs}/${id}`, signal);
}

export function enqueueVerificationBatch(offset: number, signal: AbortSignal) {
  return authenticatedRequest<{ eligible_count: number; enqueued_count: number; skipped_count: number }>(
    `${jobs}/enqueue-batch`, signal,
    { method: "POST", contentType: "application/json", body: JSON.stringify({ limit: 25, offset, dry_run: true }) },
  );
}

export function loadJobEvents(id: string, offset: number, signal: AbortSignal) {
  return authenticatedGet<{ data: {
    id: string; action: string; created_at: string; details: {
      reason: string | null; status: string | null; error_code: string | null; replacement_id: string | null;
    };
  }[] }>(`${jobs}/${id}/events?limit=20&offset=${offset}`, signal);
}

export function retryVerificationJob(id: string, reason: string, signal: AbortSignal) {
  return authenticatedRequest<{ new_job_id: string; status: "queued" | "completed" }>(
    `${jobs}/${id}/retry`, signal,
    { method: "POST", contentType: "application/json", body: JSON.stringify({ reason }) },
  );
}

export function runNextVerificationJob(signal: AbortSignal) {
  return authenticatedRequest<{ processed: boolean; job_id: string | null }>(
    "/api/v1/admin/verification-worker/run", signal,
    { method: "POST", timeoutMs: 150000 },
  );
}
