import type { ImagePickerAsset } from "expo-image-picker";
import { File } from "expo-file-system";
import { authenticatedGet, authenticatedRequest } from "./apiClient";

export type AccountProfile = {
  id: string; full_name: string | null; role: "user" | "admin"; bio: string;
  avatar_url: string | null; has_avatar: boolean; created_at: string; updated_at: string;
  contribution_count: number | null;
};
export const maxAvatarBytes = 2 * 1024 * 1024;
export function getAccountProfile(signal: AbortSignal) {
  return authenticatedGet<AccountProfile>("/api/v1/users/me/account", signal);
}
export function saveAccountProfile(fullName: string, bio: string, version: string, signal: AbortSignal) {
  return authenticatedRequest<AccountProfile>("/api/v1/users/me/account", signal, {
    method: "PATCH", contentType: "application/json",
    body: JSON.stringify({ full_name: fullName.trim(), bio: bio.trim(), expected_updated_at: version }),
  });
}
export async function uploadAvatar(photo: ImagePickerAsset, signal: AbortSignal) {
  const file = photo.file ?? new File(photo.uri);
  if (file.size > maxAvatarBytes) throw new Error("Choose a profile photo of 2 MB or less.");
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > maxAvatarBytes) throw new Error("Choose a profile photo of 2 MB or less.");
  return authenticatedRequest<AccountProfile>("/api/v1/users/me/avatar", signal, {
    method: "PUT", contentType: photo.mimeType ?? "application/octet-stream", body: bytes,
  });
}
export function removeAvatar(signal: AbortSignal) {
  return authenticatedRequest<AccountProfile>("/api/v1/users/me/avatar/remove", signal, { method: "POST" });
}
