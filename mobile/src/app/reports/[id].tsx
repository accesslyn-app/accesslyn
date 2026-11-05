import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Action, LoadingScreen, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { measurements } from "@/services/facilityService";
import { isFacilityId } from "@/services/mapService";
import { loadReport, loadReportImages, reportFeatureLabel, reportStatuses } from "@/services/reportService";

function Photos({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadReportImages(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  const [failed, setFailed] = useState(false);
  return (
    <AppCard title="Private photos">
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading photos" />}
      {result.kind === "error" && <Notice error text={result.message} />}
      {failed && <Notice error text="A photo could not load. Refresh photos to try again." />}
      {result.kind === "success" && result.data.length === 0 && <Text style={styles.body}>No photos attached.</Text>}
      {result.kind === "success" && result.data.map((photo, index) => (
        <Image key={photo.id} source={photo.url} accessibilityLabel={`Report photo ${index + 1}`}
          cachePolicy="none" onError={() => setFailed(true)} contentFit="contain"
          style={{ width: "100%", maxWidth: 420, height: 240, borderRadius: 8 }} />
      ))}
      {(failed || result.kind === "error") && (
        <Action secondary label="Refresh photos" onPress={() => { setFailed(false); retry(); }} />
      )}
    </AppCard>
  );
}

function Details({ id, submitted }: { id: string; submitted: boolean }) {
  const load = useCallback((signal: AbortSignal) => loadReport(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  const report = result.kind === "success" ? result.data : null;
  return (
    <AppScreen title="Report details" description="This observation is private to its owner and authorized reviewers.">
      <View style={styles.row}>
        <Action secondary label="Back" onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/(user)/reports");
        }} />
        <WorkspaceLink href="/(user)/reports" label="My Reports" />
      </View>
      {submitted && report && <Notice text="Your report was submitted for review." />}
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading report" />}
      {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry report" onPress={retry} /></>}
      {report && <>
        <AppCard title={report.facility_name || "Facility unavailable"}>
          <Text style={styles.body}>{reportFeatureLabel(report.feature_type)} · {reportStatuses[report.status]}</Text>
          <Text style={styles.body}>Submitted {new Date(report.created_at).toLocaleDateString()}</Text>
          <Text style={styles.body}>Observed availability: {report.is_available === null ? "Unknown" : report.is_available ? "Present" : "Absent"}</Text>
          <Text style={styles.body}>{report.observation}</Text>
          {!!report.facility_name && <WorkspaceLink href={{ pathname: "/facilities/[id]", params: { id: report.facility_id } }} label="Open facility" />}
        </AppCard>
        <AppCard title="Submitted measurements">
          {!Object.keys(report.measurements).length && <Text style={styles.body}>No measurements supplied.</Text>}
          {Object.entries(measurements).map(([key, [label, unit]]) => {
            const value = report.measurements[key];
            return typeof value === "number" ? <Text style={styles.body} key={key}>{label}: {value} {unit}</Text> : null;
          })}
        </AppCard>
        <Photos id={id} />
      </>}
    </AppScreen>
  );
}

export default function ReportDetails() {
  const { loading } = useAuth();
  const { id, submitted } = useLocalSearchParams<{ id: string; submitted?: string }>();
  if (loading) return <LoadingScreen />;
  return isFacilityId(id) ? <Details key={id} id={id.toLowerCase()} submitted={submitted === "1"} /> :
    <AppScreen title="Report unavailable" description="This report link is invalid." />;
}
