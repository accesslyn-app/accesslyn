import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles } from "@/components/layout/AppScreen";
import { AccesslynMap } from "@/components/map/AccesslynMap";
import { palette } from "@/constants/accesslyn";
import { initialBounds, markerCategories, nearbyRadiusMeters } from "@/constants/map";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadMapMarkers, validBounds } from "@/services/mapService";
import type { Bounds, FacilitySearch } from "@/types/map";

export default function Map() {
  const { height } = useWindowDimensions();
  const [selectedId, setSelectedId] = useState<string>();
  const [resetVersion, setResetVersion] = useState(0);
  const [viewport, setViewport] = useState(initialBounds);
  const [nearby, setNearby] = useState<FacilitySearch>();
  const [search, setSearch] = useState<FacilitySearch | null>(initialBounds);

  const onViewport = useCallback((bounds: Bounds) => {
    setViewport(bounds);
    setNearby(undefined);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(nearby ?? (validBounds(viewport) ? viewport : null)), 300);
    return () => clearTimeout(timer);
  }, [nearby, viewport]);

  const load = useCallback(
    (signal: AbortSignal) => search ? loadMapMarkers(search, signal) : Promise.resolve([]),
    [search],
  );
  const { result, retry } = useBackendRequest(load);
  const markers = search && result.kind === "success" ? result.data : [];
  const selected = markers.find((marker) => marker.id === selectedId);
  const showNearby = () => {
    const { min_lat, max_lat, min_lon, max_lon } = viewport;
    const lon = (min_lon + max_lon) / 2;
    const area = { lat: (min_lat + max_lat) / 2, lon: ((lon + 180) % 360 + 360) % 360 - 180, radius_m: nearbyRadiusMeters };
    setNearby(area);
    setSearch(area);
  };

  return (
    <AppScreen title="Map" description="Find published facility locations in Yerevan. Accessibility information is not yet available for these locations.">
      <View style={[styles.map, { height: Math.min(530, Math.max(300, height * 0.56)) }]}>
        <AccesslynMap markers={markers} selectedId={selected?.id} onSelect={setSelectedId} onViewport={onViewport} resetVersion={resetVersion} />
      </View>
      <Text
        accessibilityRole="link"
        style={appScreenStyles.link}
        onPress={() => void Linking.openURL("https://www.openstreetmap.org/copyright")}
      >
        Facility location data © OpenStreetMap contributors
      </Text>
      <View style={appScreenStyles.row}>
        <Action secondary label="Reset to Yerevan" onPress={() => {
          setNearby(undefined);
          setViewport(initialBounds);
          setResetVersion((count) => count + 1);
        }} />
        <Action secondary label="Search within 5 km of map center" onPress={showNearby} />
      </View>
      {!search && <EmptyState title="Zoom in to search" description="Choose a smaller area within a single map viewport." />}
      {search && result.kind === "loading" && (
        <Text accessibilityLiveRegion="polite" style={appScreenStyles.body}>Loading facilities…</Text>
      )}
      {search && result.kind === "error" && (
        <AppCard title="Facility locations unavailable">
          <Notice error text={result.message} />
          <Action secondary label="Retry facilities" onPress={retry} />
        </AppCard>
      )}
      {search && result.kind === "success" && markers.length === 0 && (
        <EmptyState title="No facilities found" description="Move the map or try searching within 5 km of the map center." />
      )}
      {!!selected && (
        <AppCard title={selected.name}>
          <Text accessibilityLiveRegion="polite" style={appScreenStyles.body}>
            {markerCategories[selected.category]} · {selected.address || "Address unavailable"}
          </Text>
          <Text style={appScreenStyles.body}>Accessibility information unavailable.</Text>
        </AppCard>
      )}
      {markers.length > 0 && (
        <AppCard title="Facilities in this area">
          {markers.map((marker) => (
            <Pressable
              key={marker.id}
              accessibilityRole="button"
              accessibilityState={{ selected: marker.id === selected?.id }}
              style={[appScreenStyles.control, marker.id === selected?.id && styles.selected]}
              onPress={() => setSelectedId(marker.id)}
            >
              <Text style={appScreenStyles.link}>{marker.name}</Text>
            </Pressable>
          ))}
        </AppCard>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  map: { position: "relative", overflow: "hidden", borderRadius: 16, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.mint },
  selected: { backgroundColor: palette.mint, borderColor: palette.teal },
});
