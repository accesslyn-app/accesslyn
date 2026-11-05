import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { yerevan } from "@/constants/map";
import { palette } from "@/constants/accesslyn";
import type { AccesslynMapProps } from "@/types/map";

export function AccesslynMap({ markers, selectedId, onSelect, resetVersion }: AccesslynMapProps) {
  const map = useRef<MapView>(null);

  useEffect(() => {
    if (resetVersion > 0) map.current?.animateToRegion(yerevan, 350);
  }, [resetVersion]);

  return (
    <MapView
      ref={map}
      accessibilityLabel="Map of Yerevan"
      initialRegion={yerevan}
      style={StyleSheet.absoluteFill}
    >
      {markers.map((marker) => (
        <Marker
          key={marker.id}
          coordinate={{ latitude: marker.latitude, longitude: marker.longitude }}
          accessibilityLabel={marker.name}
          pinColor={marker.id === selectedId ? palette.teal : palette.ink}
          onPress={() => onSelect(marker.id)}
        />
      ))}
    </MapView>
  );
}
