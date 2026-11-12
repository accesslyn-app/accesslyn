import { authenticatedGet, authenticatedRequest } from "./apiClient";
import type { ManagedFacility } from "./facilityManagementService";
import type { QualityFinding } from "./facilityQualityService";

export const statuses = [
  "open", "investigating", "proposed", "needs_revision", "approved",
  "applied", "verified", "closed_distinct", "rejected",
] as const;
export const priorities = ["P0", "P1", "P2", "P3"] as const;
export const correctionFields = ["name", "address", "description", "category", "latitude", "longitude"] as const;
export const evidenceTypes = [
  "facility_observation", "verified_reference", "manual_inspection", "test_result", "documentation",
] as const;
export const decisions = ["approved", "needs_revision", "rejected"] as const;

export type ReconciliationCase = {
  id: string;
  source_finding_id: string;
  facility_id: string;
  candidate_facility_id: string | null;
  source_facility_version: number;
  source_candidate_version: number | null;
  assigned_to: string | null;
  priority: typeof priorities[number];
  status: typeof statuses[number];
  version: number;
};
export type Proposal = {
  id: string;
  revision: number;
  proposed_by: string;
  proposed_changes: Partial<Pick<ManagedFacility, typeof correctionFields[number]>>;
  before_snapshot: ManagedFacility;
  expected_facility_version: number;
  reason: string;
};
export type ReconciliationEvent = {
  id: string;
  event_type: string;
  actor_id: string;
  new_status: string;
  created_at: string;
  details: {
    reason?: string;
    before?: ManagedFacility;
    after?: ManagedFacility;
    run_id?: string;
    remaining_findings?: number;
    replacement_finding_id?: string | null;
  };
};
type CaseDetail = {
  case: ReconciliationCase;
  finding: Pick<QualityFinding, "id" | "rule_code" | "status">;
  facility: ManagedFacility;
  candidate: ManagedFacility | null;
  proposals: Proposal[];
  evidence: {
    id: string;
    evidence_type: string;
    reference: string;
    description: string;
    content_sha256: string;
  }[];
};
type ProposalDetail = {
  case: ReconciliationCase;
  proposal: Proposal;
  decision: { reviewer_id: string; decision: string; reason: string } | null;
};

const root = "/api/v1/admin/facility-reconciliation";
export function reconciliationAction<T = unknown>(
  path: string, body: unknown, signal: AbortSignal, method: "POST" | "PATCH" = "POST",
) {
  return authenticatedRequest<T>(`${root}/${path}`, signal, {
    method, contentType: "application/json", body: JSON.stringify(body),
  });
}
export const reconciliationCases = (query: string, signal: AbortSignal) =>
  authenticatedGet<{ data: ReconciliationCase[] }>(`${root}/cases?${query}`, signal);
export const reconciliationCase = (id: string, signal: AbortSignal) =>
  authenticatedGet<CaseDetail>(`${root}/cases/${id}`, signal);
export const reconciliationProposal = (id: string, signal: AbortSignal) =>
  authenticatedGet<ProposalDetail>(`${root}/proposals/${id}`, signal);
export const reconciliationEvents = (id: string, offset: number, signal: AbortSignal) =>
  authenticatedGet<{ data: ReconciliationEvent[] }>(`${root}/cases/${id}/events?offset=${offset}`, signal);
export const reconciliationMetrics = (signal: AbortSignal) =>
  authenticatedGet<{ by_status: Record<string, number>; by_priority: Record<string, number> }>(
    `${root}/metrics`, signal,
  );
