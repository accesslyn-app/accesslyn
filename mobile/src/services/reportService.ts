import { File } from "expo-file-system";
import type { ImagePickerAsset } from "expo-image-picker";
import { authenticatedGet, authenticatedRequest } from "./apiClient";
import { featureLabels, type FeatureType, measurements } from "./facilityService";

export const reportPageSize = 20;
export const maxPhotoBytes = 5 * 1024 * 1024;
export const reportStatuses = {
  pending: "Pending", under_review: "Under review", verified: "Verified", rejected: "Rejected",
};

export const measurementFields = {
  wheelchair_ramp: ["width_cm", "length_cm", "slope_percent"],
  elevator: ["door_width_cm", "width_cm", "length_cm"],
  accessible_entrance: ["door_width_cm"],
  accessible_toilet: ["door_width_cm", "width_cm"],
  tactile_paving: ["length_cm", "width_cm"],
  handrail: ["height_cm", "length_cm"],
  accessible_parking: ["width_cm", "length_cm"],
} satisfies Record<FeatureType, (keyof typeof measurements)[]>;

type ReportSummary = {
  id: string;
  facility_id: string;
  facility_name: string | null;
  feature_type: string;
  status: keyof typeof reportStatuses;
  created_at: string;
};

export type ReportDetail = ReportSummary & {
  observation: string;
  is_available: boolean | null;
  measurements: Record<string, number>;
};

export type ReportInput = {
  request_id: string;
  observation: string;
  is_available: boolean | null;
  feature_type: FeatureType;
  measurements: Record<string, number>;
};

export function reportFeatureLabel(type: string) {
  return Object.hasOwn(featureLabels, type) ? featureLabels[type as FeatureType] : "Accessibility observation";
}

export function createReport(id: string, form: ReportInput, signal: AbortSignal) {
  return authenticatedRequest<ReportDetail>(`/api/v1/facilities/${id}/reports`, signal, {
    method: "POST", body: JSON.stringify(form), contentType: "application/json",
  });
}

export function loadMyReports(offset: number, signal: AbortSignal) {
  return authenticatedGet<{ data: ReportSummary[] }>(`/api/v1/reports/me?limit=${reportPageSize}&offset=${offset}`, signal);
}

export function loadReport(id: string, signal: AbortSignal) {
  return authenticatedGet<ReportDetail>(`/api/v1/reports/${id}`, signal);
}

export function loadReportImages(id: string, signal: AbortSignal) {
  return authenticatedGet<{ id: string; url: string }[]>(`/api/v1/reports/${id}/images`, signal);
}

export async function uploadPhoto(id: string, slot: number, photo: ImagePickerAsset, signal: AbortSignal) {
  const file = photo.file ?? new File(photo.uri);
  if (file.size > maxPhotoBytes) throw new Error("Choose a photo of 5 MB or less.");
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > maxPhotoBytes) throw new Error("Choose a photo of 5 MB or less.");
  return authenticatedRequest<{ id: string }>(`/api/v1/reports/${id}/images/${slot}`, signal, {
    method: "PUT", body: bytes, contentType: "application/octet-stream",
  });
}
