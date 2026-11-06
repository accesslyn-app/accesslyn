import { authenticatedGet, authenticatedRequest } from "./apiClient";

export const assessmentPageSize = 20;
export const assessmentLabels = {
  consistent: "No detected contradiction",
  conflicting: "Conflicting evidence",
  insufficient_evidence: "Insufficient evidence",
  needs_human_review: "Needs human review",
};

type Outcome = keyof typeof assessmentLabels;
type Observation = { is_available: boolean | null; measurements: Record<string, unknown> };
type HistoryItem = { id: string; created_at: string; outcome: Outcome; stale: boolean };

export type AssessmentDetail = {
  id: string;
  stale: boolean;
  input_snapshot: Observation & {
    status: string;
    image_ids: string[];
    analyses: {
      job_id: string; model_id: string; model_version: string; prompt_version: string;
      findings: { feature_type: string; visual_presence: string; limitations: string[] }[];
    }[];
    published: (Observation & { published_at: string }) | null;
  };
  result: {
    outcome: Outcome; engine_version: string; ontology_version: string; catalog_version: string;
    reasons: { code: string; message: string }[];
    evaluations: {
      rule_id: string | null; rule_version: string | null; rule_status: string | null;
      outcome: string; input_value: number | boolean | null; unit: string | null;
      explanation: string; source: { title: string; section: string } | null;
    }[];
  };
};

function assessmentPath(reportId: string) {
  return `/api/v1/admin/reports/${reportId}/verification-assessments`;
}

export function loadAssessments(reportId: string, offset: number, signal: AbortSignal) {
  return authenticatedGet<{ can_run: boolean; data: HistoryItem[] }>(
    `${assessmentPath(reportId)}?limit=${assessmentPageSize}&offset=${offset}`, signal,
  );
}

export function runAssessment(reportId: string, signal: AbortSignal) {
  return authenticatedRequest<{ assessment_id: string; reused: boolean }>(assessmentPath(reportId), signal, {
    method: "POST", contentType: "application/json", body: JSON.stringify({ reuse_if_unchanged: true }),
  });
}

export function loadAssessment(id: string, signal: AbortSignal) {
  return authenticatedGet<AssessmentDetail>(`/api/v1/admin/verification-assessments/${id}`, signal);
}
