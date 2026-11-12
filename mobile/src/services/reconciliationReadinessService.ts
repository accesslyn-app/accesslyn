import { authenticatedGet, authenticatedRequest } from "./apiClient";
import type { ReconciliationCase } from "./facilityReconciliationService";

const root = "/api/v1/admin";
const reconciliation = `${root}/facility-reconciliation`;
const readiness = `${root}/demonstration-readiness`;

export type Ratio = { numerator: number; denominator: number; value: number | null };
export type Metrics = {
  eligible_cases: number; open_cases: number; awaiting_review: number; approved_unapplied: number;
  awaiting_verification: number; verified_cases: number; closed_distinct: number; proposal_count: number;
  rejected_proposals: number; completion_rate: Ratio; rework_rate: Ratio;
  median_resolution_hours: number | null; application_failure_rate: Ratio; overdue_rate: Ratio;
  by_status: Record<string, number>; by_priority: Record<string, number>;
  by_investigator: Record<string, number>; by_age_level: Record<string, number>;
};
export type Findings = { code: string; severity: string; explanation?: string; source: string };
export type AgedCase = ReconciliationCase & { age_days: number; level: string; facility_name: string; overdue_stage: string | null };
export type Escalation = {
  id: string; case_id: string; level: string; policy_version: string; detected_at: string;
  threshold_at: string; acknowledged_at: string | null; acknowledgment_reason: string | null;
  facility_name: string; case_status: string;
};
export type Readiness = {
  status: string; policy_version: string; calculated_at: string; input_fingerprint: string;
  source_fingerprint: string; blockers: Findings[]; findings: Findings[];
  reconciliation_metrics: Metrics; provenance: { acceptance_run_id: string | null };
};
export type SavedReport = { id: string; created_at: string; manifest_sha256: string };
type Page<T> = { data: T[]; total: number };

export const loadAnalytics = (query: string, signal: AbortSignal) =>
  authenticatedGet<{ policy_version: string; evaluated_at: string; metrics: Metrics }>(`${reconciliation}/analytics?${query}`, signal);
export const loadAging = (query: string, signal: AbortSignal) =>
  authenticatedGet<Page<AgedCase>>(`${reconciliation}/aging?${query}`, signal);
export const loadEscalations = (offset: number, signal: AbortSignal) =>
  authenticatedGet<Page<Escalation>>(`${reconciliation}/escalations?offset=${offset}`, signal);
export const loadConsistency = (offset: number, signal: AbortSignal) =>
  authenticatedGet<Page<Findings>>(`${reconciliation}/consistency?offset=${offset}`, signal);
export const loadReadiness = (signal: AbortSignal) => authenticatedGet<Readiness>(`${readiness}/preview`, signal);
export const loadReports = (offset: number, signal: AbortSignal) =>
  authenticatedGet<{ data: SavedReport[] }>(`${readiness}/reports?offset=${offset}`, signal);
export const loadReport = (id: string, signal: AbortSignal) =>
  authenticatedGet<SavedReport & { manifest: Readiness; stale: boolean }>(`${readiness}/reports/${id}`, signal);
function post<T>(path: string, body: unknown, signal: AbortSignal) {
  return authenticatedRequest<T>(path, signal, {
    method: "POST", contentType: "application/json", body: JSON.stringify(body),
  });
}
export const evaluateEscalations = (signal: AbortSignal) => post(`${reconciliation}/escalations/evaluate`, {}, signal);
export const acknowledgeEscalation = (id: string, reason: string, signal: AbortSignal) =>
  post(`${reconciliation}/escalations/${id}/acknowledge`, { reason }, signal);
export const saveReadiness = (assessment: Readiness, signal: AbortSignal) =>
  post(`${readiness}/reports`, {
    input_fingerprint: assessment.input_fingerprint,
    acceptance_run_id: assessment.provenance.acceptance_run_id,
  }, signal);
