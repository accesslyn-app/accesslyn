import { router, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator } from "react-native";
import { Action, LoadingScreen, Notice } from "@/components/auth/AuthUI";
import { AppScreen } from "@/components/layout/AppScreen";
import { ReportForm } from "@/components/reports/ReportForm";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadFacilityDetails } from "@/services/facilityService";
import { isFacilityId } from "@/services/mapService";

function NewReport({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadFacilityDetails(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  return (
    <AppScreen title="Report accessibility" description={result.kind === "success" ? result.data.name : "Submit an observation about a published facility."}>
      <Action secondary label="Back to facility" onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/facilities/[id]", params: { id } });
      }} />
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading facility" />}
      {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry facility" onPress={retry} /></>}
      {result.kind === "success" && <ReportForm id={id} />}
    </AppScreen>
  );
}

export default function ReportRoute() {
  const { loading } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (loading) return <LoadingScreen />;
  return isFacilityId(id) ? <NewReport key={id} id={id.toLowerCase()} /> :
    <AppScreen title="Report unavailable" description="This facility link is invalid." />;
}
