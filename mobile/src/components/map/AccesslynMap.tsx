import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { yerevan } from "@/constants/map";
import { palette } from "@/constants/accesslyn";
import type { AccesslynMapProps } from "@/types/map";

export function AccesslynMap({ markers, selectedId, onSelect, onViewport, resetVersion }: AccesslynMapProps) {
  const map = useRef<MapView>(null);

  useEffect(() => {
    if (resetVersion > 0) map.current?.animateToRegion(yerevan, 350);
  }, [resetVersion]);

  return (
    <MapView
      ref={map}
      accessibilityLabel="Map of Yerevan"
      initialRegion={yerevan}
      onRegionChangeComplete={({ latitude, longitude, latitudeDelta, longitudeDelta }) => onViewport({
        min_lat: Math.max(-90, latitude - latitudeDelta / 2),
        min_lon: longitude - longitudeDelta / 2,
        max_lat: Math.min(90, latitude + latitudeDelta / 2),
        max_lon: longitude + longitudeDelta / 2,
      })}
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
