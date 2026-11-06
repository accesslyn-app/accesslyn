import type { MapMarker } from "@/types/map";
import { authenticatedGet } from "./apiClient";
import { isMarker } from "./mapService";

export const featureLabels = {
  wheelchair_ramp: "Wheelchair ramp",
  elevator: "Elevator",
  accessible_entrance: "Accessible entrance",
  accessible_toilet: "Accessible toilet",
  tactile_paving: "Tactile paving",
  handrail: "Handrail",
  accessible_parking: "Accessible parking",
};

export const measurements = {
  width_cm: ["Width", "cm"],
  height_cm: ["Height", "cm"],
  length_cm: ["Length", "cm"],
  door_width_cm: ["Door width", "cm"],
  slope_percent: ["Slope", "%"],
};

export type FeatureType = keyof typeof featureLabels;
type AccessibilityFeature = {
  id: string;
  feature_type: FeatureType;
  is_available: boolean;
  condition: "good" | "moderate" | "poor" | "unknown" | null;
  published_at?: string | null;
  published_fields?: string[];
  details: Partial<Record<keyof typeof measurements, number>>;
};

export type FacilityDetail = Omit<MapMarker, "address"> & {
  address: string | null;
  description: string | null;
};

export function loadFacilityDetails(id: string, signal: AbortSignal) {
  return authenticatedGet<FacilityDetail>(`/api/v1/facilities/${id}`, signal);
}

export async function loadFacilityFeatures(id: string, signal: AbortSignal) {
  const payload = await authenticatedGet<{
    facility_id: string;
    features: AccessibilityFeature[];
  }>(`/api/v1/facilities/${id}/accessibility-features`, signal);
  if (payload.facility_id !== id || !Array.isArray(payload.features)) {
    throw new Error("The accessibility service returned invalid records. Try again.");
  }
  return payload.features;
}

export const facilityPageSize = 25;

export async function loadFacilityPage(offset: number, signal: AbortSignal) {
  const response = await authenticatedGet<{ data: unknown[]; count: number }>(
    `/api/v1/facilities?limit=${facilityPageSize}&offset=${offset}`, signal,
  );
  if (!Array.isArray(response.data) || response.data.length !== response.count
    || response.count > facilityPageSize || !response.data.every(isMarker)) {
    throw new Error("The facility directory returned invalid records. Try again.");
  }
  return response.data;
}
