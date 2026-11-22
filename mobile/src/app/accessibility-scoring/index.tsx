import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { Action, LoadingScreen, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { facilityPageSize, loadFacilityPage } from "@/services/facilityService";

function FacilityPicker() {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => loadFacilityPage(offset, signal), [offset]);
  const { result, retry } = useBackendRequest(load);
  const facilities = result.kind === "success" ? result.data : [];
  return (
    <AppScreen admin title="Accessibility scoring" description="Choose a facility for an internal demonstration score based on published measurements.">
      <ResponsiveGrid><WorkspaceLink href="/(admin)/dashboard" label="Admin Overview" /></ResponsiveGrid>
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading facilities" />}
      {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry facilities" onPress={retry} /></>}
      {result.kind === "success" && !facilities.length && <EmptyState title="No facilities on this page" description="Published facilities appear here when available." />}
      {facilities.map((facility) => (
        <AppCard key={facility.id} title={facility.name}>
          {facility.address && <Text style={styles.body}>{facility.address}</Text>}
          <WorkspaceLink href={{ pathname: "/accessibility-scoring/[id]", params: { id: facility.id } }} label={`Inspect ${facility.name}`} />
        </AppCard>
      ))}
      <ResponsiveGrid>
        {offset > 0 && <Action secondary label="Previous page" onPress={() => setOffset((value) => value - facilityPageSize)} />}
        {offset + facilityPageSize <= 10000 && facilities.length === facilityPageSize && (
          <Action secondary label="Next page" onPress={() => setOffset((value) => value + facilityPageSize)} />
        )}
      </ResponsiveGrid>
    </AppScreen>
  );
}

export default function AccessibilityScoring() {
  const { loading } = useAuth();
  return loading ? <LoadingScreen /> : <FacilityPicker />;
}
