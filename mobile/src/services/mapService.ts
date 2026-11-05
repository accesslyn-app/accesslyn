import { markerCategories } from "@/constants/map";
import type { Bounds, FacilitySearch, MapMarker } from "@/types/map";
import { authenticatedGet } from "./apiClient";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function inRange(value: unknown, maximum: number) {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= maximum;
}

export function isFacilityId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
}

export function isMarker(value: unknown): value is MapMarker {
  return isRecord(value)
    && isFacilityId(value.id)
    && typeof value.name === "string" && value.name.trim() !== ""
    && typeof value.category === "string" && Object.hasOwn(markerCategories, value.category)
    && inRange(value.latitude, 90) && inRange(value.longitude, 180)
    && (value.address === undefined || typeof value.address === "string")
    && (value.distance_m === undefined ||
      (typeof value.distance_m === "number" && Number.isFinite(value.distance_m) && value.distance_m >= 0))
    && value.status === "verified";
}

export function validBounds(bounds: Bounds) {
  const { min_lat, min_lon, max_lat, max_lon } = bounds;
  return min_lat >= -90 && max_lat <= 90 && min_lon >= -180 && max_lon <= 180
    && max_lat > min_lat && max_lat - min_lat <= 2
    && max_lon > min_lon && max_lon - min_lon <= 2;
}

export async function loadMapMarkers(search: FacilitySearch, signal: AbortSignal): Promise<MapMarker[]> {
  const params = new URLSearchParams({ limit: "100" });
  for (const [key, value] of Object.entries(search)) params.set(key, String(value));
  const response = await authenticatedGet<unknown>(`/api/v1/facilities?${params}`, signal);
  if (!isRecord(response) || !Array.isArray(response.data)
    || response.data.length > 100 || response.count !== response.data.length
    || !response.data.every(isMarker)
    || new Set(response.data.map((marker) => marker.id)).size !== response.data.length) {
    throw new Error("The facility service returned invalid records. Try again.");
  }
  return response.data;
}
