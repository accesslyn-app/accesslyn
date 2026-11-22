import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { yerevan } from "@/constants/map";
import { palette } from "@/constants/accesslyn";
import type { AccesslynMapProps } from "@/types/map";

export function AccesslynMap({ markers, selectedId, onSelect, onViewport, resetVersion, initialViewport }: AccesslynMapProps) {
  const map = useRef<MapView>(null);

  const previousReset = useRef(resetVersion);
  useEffect(() => {
    if (resetVersion !== previousReset.current) map.current?.animateToRegion(yerevan, 350);
    previousReset.current = resetVersion;
  }, [resetVersion]);

  return (
    <MapView
      ref={map}
      accessibilityLabel="Map of Yerevan"
      initialRegion={initialViewport ? {
        latitude: (initialViewport.min_lat + initialViewport.max_lat) / 2,
        longitude: (initialViewport.min_lon + initialViewport.max_lon) / 2,
        latitudeDelta: initialViewport.max_lat - initialViewport.min_lat,
        longitudeDelta: initialViewport.max_lon - initialViewport.min_lon,
      } : yerevan}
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
