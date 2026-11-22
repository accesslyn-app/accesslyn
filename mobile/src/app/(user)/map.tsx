import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useReducedMotion } from "@/components/ui/MotionSurface";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Linking, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles } from "@/components/layout/AppScreen";
import { AccesslynMap } from "@/components/map/AccesslynMap";
import { palette } from "@/constants/accesslyn";
import { initialBounds, nearbyRadiusMeters } from "@/constants/map";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadMapMarkers, validBounds } from "@/services/mapService";
import type { Bounds, FacilitySearch } from "@/types/map";

export default function Map() {
  const { height, width } = useWindowDimensions();
  const [fullscreen, setFullscreen] = useState(false);
  const reducedMotion = useReducedMotion();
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
  const openFacility = (id: string) => {
    setSelectedId(id);
    setFullscreen(false);
    router.push({ pathname: "/facilities/[id]", params: { id } });
  };
  const showNearby = () => {
    const { min_lat, max_lat, min_lon, max_lon } = viewport;
    const lon = (min_lon + max_lon) / 2;
    const area = { lat: (min_lat + max_lat) / 2, lon: ((lon + 180) % 360 + 360) % 360 - 180, radius_m: nearbyRadiusMeters };
    setNearby(area);
    setSearch(area);
  };

  function reset() {
    setNearby(undefined); setViewport(initialBounds); setResetVersion(count => count + 1);
  }
  const canvas = <AccesslynMap markers={markers} selectedId={selected?.id} onSelect={openFacility} onViewport={onViewport} resetVersion={resetVersion} initialViewport={viewport} expanded={fullscreen} />;
  return (
    <AppScreen title="Map" description="Find published facility locations in Yerevan. Accessibility information is not yet available for these locations.">
      <Action label="Open full-screen map" onPress={() => setFullscreen(true)} />
      <Text style={appScreenStyles.body}>Drag to explore, use the zoom controls, or expand the map for more room. Tap a facility marker to view its details.</Text>
      <View style={[styles.map, { height: Math.min(530, Math.max(300, height * 0.56)) }]}>
        {!fullscreen && canvas}
      </View>
      <Modal visible={fullscreen} animationType={reducedMotion ? "none" : "fade"} presentationStyle="fullScreen" onRequestClose={() => setFullscreen(false)}>
        <SafeAreaProvider><SafeAreaView style={styles.fullscreen}>
          <View style={[styles.mapHeader, width < 600 && { flexDirection: "column", alignItems: "stretch" }]}>
            <Text accessibilityRole="header" style={styles.mapTitle}>Explore facilities</Text>
            <Action secondary compact label="Exit full-screen map" onPress={() => setFullscreen(false)} />
          </View>
          <View style={styles.fullCanvas}>{fullscreen && canvas}</View>
          <View style={styles.mapFooter}>
            {result.kind === "error" ? <><Notice error text={result.message} /><Action secondary label="Retry facilities" onPress={retry} /></> :
              <Text accessibilityLiveRegion="polite" style={appScreenStyles.body}>{result.kind === "loading" ? "Loading facilities…" : `${markers.length} facilities in this area · Tap a marker for details`}</Text>}
            <ResponsiveGrid minItemWidth={120}><Action secondary label="Reset view" onPress={reset} /><Action label="Search 5 km" onPress={showNearby} /></ResponsiveGrid>
          </View>
        </SafeAreaView></SafeAreaProvider>
      </Modal>
      <Text
        accessibilityRole="link"
        style={appScreenStyles.link}
        onPress={() => void Linking.openURL("https://www.openstreetmap.org/copyright")}
      >
        Facility location data © OpenStreetMap contributors
      </Text>
      <ResponsiveGrid>
        <Action secondary label="Reset to Yerevan" onPress={reset} />
        <Action secondary label="Search within 5 km of map center" onPress={showNearby} />
      </ResponsiveGrid>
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
      {markers.length > 0 && (
        <AppCard title="Facilities in this area">
          {markers.map((marker) => (
            <Pressable
              key={marker.id}
              accessibilityRole="button"
              accessibilityState={{ selected: marker.id === selected?.id }}
              style={[appScreenStyles.control, marker.id === selected?.id && styles.selected]}
              onPress={() => openFacility(marker.id)}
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
  fullscreen: { flex: 1, backgroundColor: palette.paper },
  mapHeader: { padding: 16, gap: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" },
  mapTitle: { color: palette.ink, fontSize: 20, fontWeight: "700", textAlign: "center" },
  fullCanvas: { flex: 1, minHeight: 180, position: "relative", backgroundColor: palette.mint },
  mapFooter: { padding: 16, gap: 12, backgroundColor: palette.white },
  map: { position: "relative", overflow: "hidden", borderRadius: 16, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.mint },
  selected: { backgroundColor: palette.mint, borderColor: palette.teal },
});
