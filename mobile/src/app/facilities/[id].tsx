import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Action, LoadingScreen, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { markerCategories } from "@/constants/map";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { featureLabels, loadFacilityDetails, loadFacilityFeatures, measurements, type FeatureType } from "@/services/facilityService";
import { isFacilityId } from "@/services/mapService";

function Back() {
  return (
    <ResponsiveGrid>
      <Action secondary label="Back" onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/(user)/facilities");
      }} />
    </ResponsiveGrid>
  );
}

function Accessibility({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadFacilityFeatures(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  if (result.kind === "loading") return <ActivityIndicator accessibilityLabel="Loading accessibility features" />;
  if (result.kind === "error") return (
    <AppCard title="Accessibility">
      <Notice error text={result.message} />
      <Action secondary label="Retry accessibility information" onPress={retry} />
    </AppCard>
  );

  const features = result.data;
  return (
    <>
      {features.length === 0 && (
        <EmptyState
          title="No accessibility information yet"
          description="The directory has no accessibility records for this facility. The availability of these features is unknown."
        />
      )}
      <AppCard title="Accessibility features">
        {features.length > 0 && (
          <Text style={styles.body}>Published values come from reviewed observations. Other recorded values are unverified.</Text>
        )}
        {(Object.keys(featureLabels) as FeatureType[]).map((type) => {
          const feature = features.find((record) => record.feature_type === type);
          return (
            <View key={type} style={styles.control}>
              <Text style={styles.link}>{featureLabels[type]}</Text>
              <Text style={styles.body}>
                {feature ? `${feature.is_available ? "Reported present" : "Reported absent"} · ${feature.published_fields?.includes("is_available") ? "Published" : "Unverified"}` : "Unknown"}
              </Text>
              {!!feature?.published_at && (
                <Text style={styles.body}>Reviewed report publication: {new Date(feature.published_at).toLocaleDateString()}</Text>
              )}
              {feature?.condition && feature.condition !== "unknown" && (
                <Text style={styles.body}>Reported condition: {feature.condition}</Text>
              )}
              {feature && Object.entries(measurements).map(([key, [label, unit]]) => {
                const value = feature.details[key as keyof typeof measurements];
                return typeof value === "number" ? <Text key={key} style={styles.body}>{label}: {value} {unit}{feature.published_fields?.includes(key) ? " · Published" : ""}</Text> : null;
              })}
            </View>
          );
        })}
      </AppCard>
    </>
  );
}

function Details({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadFacilityDetails(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  const facility = result.kind === "success" ? result.data : null;
  return (
    <AppScreen title={facility?.name || "Facility details"} description="Published location and available accessibility information.">
      <Back />
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading facility" />}
      {result.kind === "error" && (
        <AppCard title="Facility details unavailable">
          <Notice error text={result.message} />
          <Action secondary label="Retry facility details" onPress={retry} />
        </AppCard>
      )}
      {facility && (
        <>
          <AppCard title="Facility information">
            <Text style={styles.body}>{markerCategories[facility.category]} · Published location</Text>
            <Text style={styles.body}>{facility.address || "Address unavailable"}</Text>
            {!!facility.description && <Text style={styles.body}>{facility.description}</Text>}
            <Text style={styles.body}>Map coordinates: {facility.latitude.toFixed(5)}, {facility.longitude.toFixed(5)}</Text>
          </AppCard>
          <ResponsiveGrid>
            <WorkspaceLink href={{ pathname: "/facilities/[id]/report", params: { id } }} label="Report accessibility" />
          </ResponsiveGrid>
          <Accessibility id={id} />
        </>
      )}
    </AppScreen>
  );
}

export default function FacilityDetails() {
  const { loading } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (loading) return <LoadingScreen />;
  if (isFacilityId(id)) return <Details id={id.toLowerCase()} />;
  return (
    <AppScreen title="Facility unavailable" description="This facility link is invalid.">
      <Back />
    </AppScreen>
  );
}
