import { authenticatedGet, authenticatedRequest } from "./apiClient";

export const queueStates = ["queued", "running", "completed", "failed", "dead_letter"] as const;
type QueueState = typeof queueStates[number];
export const stateLabels: Record<QueueState, string> = {
  queued: "Queued", running: "Running", completed: "Completed", failed: "Failed", dead_letter: "Dead letter",
};

export type Job = {
  id: string; report_id: string; status: QueueState; attempt_count: number; max_attempts: number;
  assessment_id: string | null; error_code: string | null; available_at: string;
  created_at: string; started_at: string | null; completed_at: string | null;
};

type Summary = Record<QueueState, number> & {
  enqueue_configured: boolean; last_completed_at: string | null; success_rate_24h: number | null;
};

const jobs = "/api/v1/admin/verification-jobs";

export async function loadAutomation(offset: number, signal: AbortSignal) {
  const [summary, page] = await Promise.all([
    authenticatedGet<Summary>("/api/v1/admin/verification-worker/status", signal),
    authenticatedGet<{ data: Job[] }>(`${jobs}?limit=20&offset=${offset}`, signal),
  ]);
  return { summary, jobs: page.data };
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
