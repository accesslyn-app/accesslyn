import { authenticatedGet, authenticatedRequest } from "./apiClient";
import type { ReportDetail, reportStatuses } from "./reportService";

export type QueueStatus = Extract<keyof typeof reportStatuses, "pending" | "verified" | "rejected">;
export type Decision = "approve" | "reject";
export const reviewPageSize = 20;

type Dashboard = {
  total_reports: number;
  pending_reports: number;
  verified_reports: number;
  rejected_reports: number;
  total_facilities: number;
};

type QueueItem = Omit<ReportDetail, "observation" | "is_available" | "measurements"> & { image_count: number };
export type ReviewDetail = ReportDetail & {
  image_count: number;
  review: { reviewed_by: string | null; reviewed_at: string; review_note: string | null } | null;
};

export function loadDashboard(signal: AbortSignal) {
  return authenticatedGet<Dashboard>("/api/v1/admin/dashboard/summary", signal);
}

export function loadReviewQueue(status: QueueStatus, offset: number, signal: AbortSignal) {
  return authenticatedGet<{ data: QueueItem[] }>(
    `/api/v1/admin/reports?status=${status}&limit=${reviewPageSize}&offset=${offset}`, signal,
  );
}

export function loadReviewDetail(id: string, signal: AbortSignal) {
  return authenticatedGet<ReviewDetail>(`/api/v1/admin/reports/${id}`, signal);
}

export function loadReviewPhotos(id: string, signal: AbortSignal) {
  return authenticatedGet<{ id: string; url: string }[]>(`/api/v1/admin/reports/${id}/images`, signal);
}

export function submitDecision(id: string, decision: Decision, note: string, signal: AbortSignal) {
  return authenticatedRequest<{ report_id: string; status: "verified" | "rejected"; reviewed_at: string }>(
    `/api/v1/admin/reports/${id}/decision`, signal,
    { method: "POST", contentType: "application/json", body: JSON.stringify({ decision, review_note: note }) },
  );
}
