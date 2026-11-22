import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { markerCategories } from "@/constants/map";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { facilityPageSize, loadFacilityPage } from "@/services/facilityService";

export default function Facilities() {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => loadFacilityPage(offset, signal), [offset]);
  const { result, retry } = useBackendRequest(load);

  return (
    <AppScreen title="Facilities" description="Browse published medical facility locations and their available accessibility information.">
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading facilities" />}
      {result.kind === "error" && (
        <AppCard title="Directory unavailable">
          <Notice error text={result.message} />
          <Action secondary label="Retry directory" onPress={retry} />
        </AppCard>
      )}
      {result.kind === "success" && result.data.length === 0 && (
        <EmptyState title="No facilities on this page" description="Published locations will appear here when available." />
      )}
      {result.kind === "success" && result.data.map((facility) => (
        <AppCard key={facility.id} title={facility.name}>
          <Text style={styles.body}>{markerCategories[facility.category]} · {facility.address || "Address unavailable"}</Text>
          <WorkspaceLink
            href={{ pathname: "/facilities/[id]", params: { id: facility.id } }}
            label={`View details for ${facility.name}`}
          />
        </AppCard>
      ))}
      <ResponsiveGrid>
        {offset > 0 && <Action secondary label="Previous page" onPress={() => setOffset((value) => value - facilityPageSize)} />}
        {offset + facilityPageSize <= 10000 && result.kind === "success" && result.data.length === facilityPageSize && (
          <Action secondary label="Next page" onPress={() => setOffset((value) => value + facilityPageSize)} />
        )}
      </ResponsiveGrid>
    </AppScreen>
  );
}
