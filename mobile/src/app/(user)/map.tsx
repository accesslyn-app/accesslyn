import { useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles } from "@/components/layout/AppScreen";
import { AccesslynMap } from "@/components/map/AccesslynMap";
import { palette } from "@/constants/accesslyn";
import { markerCategories } from "@/constants/map";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadMapMarkers } from "@/services/mapService";

export default function Map() {
  const { result, retry } = useBackendRequest(loadMapMarkers);
  const { height } = useWindowDimensions();
  const [selectedId, setSelectedId] = useState<string>();
  const [resetVersion, setResetVersion] = useState(0);
  const markers = result.kind === "success" ? result.data : [];
  const selected = markers.find((marker) => marker.id === selectedId);

  return (
    <AppScreen title="Map" description="Explore Yerevan with sample pins. These pins do not identify real medical facilities.">
      <View style={[styles.map, { height: Math.min(530, Math.max(300, height * 0.56)) }]}>
        <AccesslynMap
          markers={markers}
          selectedId={selected?.id}
          onSelect={setSelectedId}
          resetVersion={resetVersion}
        />
      </View>
      <View style={appScreenStyles.row}>
        <Action secondary label="Reset to Yerevan" onPress={() => setResetVersion((count) => count + 1)} />
      </View>
      {result.kind === "loading" && (
        <Text accessibilityLiveRegion="polite" style={appScreenStyles.body}>Loading demo markers…</Text>
      )}
      {result.kind === "error" && (
        <AppCard title="Demo markers unavailable">
          <Notice error text={result.message} />
          <Action secondary label="Retry markers" onPress={retry} />
        </AppCard>
      )}
      {result.kind === "success" && markers.length === 0 && (
        <EmptyState title="No demo markers available" description="You can still explore the map of Yerevan." />
      )}
      {!!selected && (
        <AppCard title={selected.name}>
          <Text accessibilityLiveRegion="polite" style={appScreenStyles.body}>
            {markerCategories[selected.category]} · Demonstration only
          </Text>
        </AppCard>
      )}
      {markers.length > 0 && (
        <AppCard title="Demo locations">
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
