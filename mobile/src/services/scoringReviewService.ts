import { authenticatedGet, authenticatedRequest } from "./apiClient";
import type { ScoreDetail } from "./scoringService";

export type ReviewSummary = {
  total: number; assigned: number; reviewed: number; correct: number; incorrect: number; uncertain: number;
  explanation_issues: number; coverage_issues: number; coverage_uncertain: number; blocking: number;
  completion_rate: number | null; correctness_agreement: number | null;
  explanation_issue_rate: number | null; coverage_issue_rate: number | null; can_finalize: boolean;
};
export type ReviewBatch = {
  id: string; title: string; status: "draft" | "in_review" | "finalized" | "cancelled";
  created_by: string; created_at: string; protocol_version: string; scoring_model_version: string;
  selection_seed: string; selection_manifest: { strata: Record<string, string>; selected_count: number; limitations: string[] };
};
export type ReviewItem = { id: string; batch_id: string; score_snapshot_id: string; source_kind: string;
  stratum_codes: string[]; assigned_reviewer_id: string | null };
export type FeedbackInput = {
  correctness: "correct" | "incorrect" | "uncertain";
  explanation_quality: "clear" | "needs_improvement" | "unclear";
  coverage_assessment: "appropriate" | "inappropriate" | "uncertain";
  issue_codes: string[]; comment: string; expected_revision: number;
};
export type FeedbackRecord = FeedbackInput & { id: string; reviewer_id: string; revision: number; created_at: string };
export type ReviewItemDetail = { item: ReviewItem; batch: ReviewBatch; score: ScoreDetail; feedback: FeedbackRecord[] };
export type ReviewEvidence = { manifest_sha256: string; canonical_manifest: string; finalized_at: string;
  finalized_by: string; evidence_version: string; manifest: { limitations: string[]; metrics: ReviewSummary; items: unknown[] } };
const root = "/api/v1/admin/scoring-reviews";
export const issueCodes = ["FORMULA_MISMATCH", "COVERAGE_MISMATCH", "MISSING_EXPLANATION", "MISLEADING_EXPLANATION", "INCORRECT_APPLICABILITY", "STALE_SNAPSHOT", "PROVENANCE_MISSING", "UNSUPPORTED_RULE_HANDLING", "INVALID_INPUT_HANDLING", "UI_DISPLAY_MISMATCH", "OTHER"];
const write = <T>(path: string, body: unknown, signal: AbortSignal, method: "POST" | "PATCH" = "POST") =>
  authenticatedRequest<T>(root + path, signal, { method, contentType: "application/json", body: JSON.stringify(body) });
export async function reviewBatches(offset: number, signal: AbortSignal) {
  const page = await authenticatedGet<{ data: ReviewBatch[] }>(`${root}/batches?limit=20&offset=${offset}`, signal);
  return Promise.all(page.data.map(async (batch) => ({ batch,
    summary: await authenticatedGet<ReviewSummary>(`${root}/batches/${batch.id}/summary`, signal) })));
}
export function createReview(title: string, seed: string, signal: AbortSignal, previousBatch?: string) {
  return write<{ batch_id: string }>("/batches", { title, selection_seed: seed, target_sample_size: 12, ...(previousBatch ? { previous_batch_id: previousBatch } : {}) }, signal);
}
export async function reviewBatch(id: string, signal: AbortSignal) {
  const [batch, items, summary] = await Promise.all([
    authenticatedGet<ReviewBatch>(`${root}/batches/${id}`, signal),
    authenticatedGet<{ data: ReviewItem[] }>(`${root}/batches/${id}/items`, signal),
    authenticatedGet<ReviewSummary>(`${root}/batches/${id}/summary`, signal),
  ]);
  return { batch, items: items.data, summary };
}
export const reviewItem = (id: string, signal: AbortSignal) => authenticatedGet<ReviewItemDetail>(`${root}/items/${id}`, signal);
export const assignReviewer = (id: string, reviewer: string, signal: AbortSignal) => write(`/items/${id}/assignment`, { reviewer_id: reviewer }, signal, "PATCH");
export const batchTransition = (id: string, action: "start" | "finalize" | "cancel", signal: AbortSignal) => write(`/batches/${id}/${action}`, {}, signal);
export const submitFeedback = (id: string, input: FeedbackInput, signal: AbortSignal) => write(`/items/${id}/feedback`, input, signal);
export const reviewEvidence = (id: string, signal: AbortSignal) => authenticatedGet<ReviewEvidence>(`${root}/batches/${id}/evidence`, signal);
