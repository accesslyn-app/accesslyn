import { markerCategories } from "@/constants/map";
import type { MapMarker } from "@/types/map";
import { authenticatedGet } from "./apiClient";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function inRange(value: unknown, maximum: number) {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= maximum;
}

function isMarker(value: unknown): value is MapMarker {
  return isRecord(value)
    && typeof value.id === "string" && value.id.trim() !== ""
    && typeof value.name === "string" && value.name.trim() !== ""
    && typeof value.category === "string" && Object.hasOwn(markerCategories, value.category)
    && inRange(value.latitude, 90) && inRange(value.longitude, 180)
    && value.status === "demo" && value.is_demo === true;
}

export async function loadMapMarkers(signal: AbortSignal): Promise<MapMarker[]> {
  const response = await authenticatedGet<unknown>("/api/v1/map/markers", signal);
  if (!isRecord(response) || response.source !== "demo"
    || !Array.isArray(response.data) || response.count !== response.data.length
    || !response.data.every(isMarker)
    || new Set(response.data.map((marker) => marker.id)).size !== response.data.length) {
    throw new Error("The map service returned invalid marker data. Try again.");
  }
  return response.data;
}
