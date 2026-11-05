import { authenticatedGet } from "./apiClient";

type BackendProfile = { id: string; full_name: string | null; role: "user" | "admin" };
type AdminStatus = { authorized: true; role: "admin" };

export function getBackendProfile(signal: AbortSignal) {
  return authenticatedGet<BackendProfile>("/api/v1/users/me", signal);
}

export function getAdminStatus(signal: AbortSignal) {
  return authenticatedGet<AdminStatus>("/api/v1/admin/status", signal);
}
