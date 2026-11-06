import { authenticatedGet, authenticatedRequest } from "./apiClient";
import type { measurements } from "./facilityService";

export type MeasurementKey = keyof typeof measurements;
export type Values = { is_available: boolean | null; measurements: Partial<Record<MeasurementKey, number>> };
type Candidate = { report_id: string; facility_id: string; facility_name: string; feature_type: string; verified_at: string | null };
type History = Omit<Candidate, "verified_at"> & {
  action: "feature_published" | "publication_dismissed";
  performed_by: string | null; performed_at: string; reason: string;
  previous_values: Values; published_values: Values | null;
};
export type PublicationItem = Candidate | History;
export type Preview = Omit<Candidate, "verified_at"> & {
  current: Values; proposed: Values; version: string; has_feature: boolean;
  publication_status: "unpublished" | "published" | "dismissed";
};
export type PublishOptions = { expected_version: string; include_availability: boolean; measurement_keys: MeasurementKey[] };

export const publicationPageSize = 20;

export function loadCandidates(offset: number, signal: AbortSignal) {
  return authenticatedGet<{ data: Candidate[]; total: number }>(
    `/api/v1/admin/publication-candidates?limit=${publicationPageSize}&offset=${offset}`, signal,
  );
}

export function loadPublicationCount(signal: AbortSignal) {
  return authenticatedGet<{ total: number }>("/api/v1/admin/publication-candidates?limit=1", signal);
}

export function loadPublicationHistory(offset: number, signal: AbortSignal) {
  return authenticatedGet<{ data: History[] }>(
    `/api/v1/admin/publications?limit=${publicationPageSize}&offset=${offset}`, signal,
  );
}

export function loadPublicationPreview(id: string, signal: AbortSignal) {
  return authenticatedGet<Preview>(`/api/v1/admin/reports/${id}/publication-preview`, signal);
}

export function decidePublication(id: string, reason: string, fields: PublishOptions | null, signal: AbortSignal) {
  return authenticatedRequest<{ publication_status: "published" | "dismissed" }>(
    `/api/v1/admin/reports/${id}/${fields ? "publish" : "dismiss-publication"}`, signal,
    { method: "POST", contentType: "application/json", body: JSON.stringify({ reason, ...fields }) },
  );
}
