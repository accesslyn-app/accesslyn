export type FacilityCategory = "hospital" | "clinic" | "pharmacy" | "medical_center" | "other";

export type MapMarker = {
  id: string;
  name: string;
  category: FacilityCategory;
  address?: string;
  latitude: number;
  longitude: number;
  status: "verified";
  distance_m?: number;
};

export type Bounds = { min_lat: number; min_lon: number; max_lat: number; max_lon: number };
export type FacilitySearch = Bounds | { lat: number; lon: number; radius_m: number };

export type AccesslynMapProps = {
  markers: readonly MapMarker[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  onViewport: (bounds: Bounds) => void;
  resetVersion: number;
  initialViewport?: Bounds;
  expanded?: boolean;
};
