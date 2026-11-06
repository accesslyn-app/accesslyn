import { authenticatedGet, authenticatedRequest } from "./apiClient";

export type AnalysisJob = {
  id: string;
  image_id: string;
  status: "queued" | "processing" | "completed" | "failed";
  model_id: string;
  model_version: string;
  prompt_version: string;
  created_at: string;
  completed_at: string | null;
  findings: {
    feature_type: string;
    visual_presence: "present" | "possibly_present" | "not_visible" | "uncertain";
    confidence: number | null;
    limitations: ("image_only" | "no_scale" | "limited_visibility")[];
  }[];
};

export function loadAnalysisHistory(id: string, offset: number, signal: AbortSignal) {
  return authenticatedGet<{ enabled: boolean; data: AnalysisJob[] }>(
    `/api/v1/admin/reports/${id}/ai-analyses?limit=20&offset=${offset}`, signal,
  );
}

export function requestAnalysis(id: string, photoId: string, signal: AbortSignal) {
  return authenticatedRequest<{ job_id: string }>(
    `/api/v1/admin/reports/${id}/ai-analysis`, signal,
    { method: "POST", contentType: "application/json", body: JSON.stringify({ image_ids: [photoId] }) },
  );
}
