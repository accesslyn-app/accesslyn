export type MapMarker = {
  id: string;
  name: string;
  category: "hospital" | "clinic" | "medical_center";
  latitude: number;
  longitude: number;
  status: "demo";
  is_demo: true;
};

export type AccesslynMapProps = {
  markers: readonly MapMarker[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  resetVersion: number;
};
