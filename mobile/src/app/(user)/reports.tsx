import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadMyReports, reportFeatureLabel, reportPageSize, reportStatuses } from "@/services/reportService";

export default function Reports() {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => loadMyReports(offset, signal), [offset]);
  const { result, retry } = useBackendRequest(load);
  useFocusEffect(useCallback(() => { setOffset(0); retry(); }, [retry]));
  const reports = result.kind === "success" ? result.data.data : [];
  return (
    <AppScreen title="My Reports" description="Track your private accessibility observations and their review status.">
      <ResponsiveGrid><WorkspaceLink href="/(user)/facilities" label="Choose a facility to report on" /></ResponsiveGrid>
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading reports" />}
      {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry reports" onPress={retry} /></>}
      {result.kind === "success" && reports.length === 0 && (
        <EmptyState title={offset ? "No more reports" : "No reports yet"} description="To send an observation, open a facility and select Report accessibility." />
      )}
      {reports.map((report) => (
        <AppCard key={report.id} title={report.facility_name || "Facility unavailable"}>
          <Text style={styles.body}>{reportFeatureLabel(report.feature_type)} · {reportStatuses[report.status]}</Text>
          <Text style={styles.body}>{new Date(report.created_at).toLocaleDateString()}</Text>
          <WorkspaceLink href={{ pathname: "/reports/[id]", params: { id: report.id } }} label="View report" />
        </AppCard>
      ))}
      <ResponsiveGrid>
        {offset > 0 && <Action secondary label="Previous page" onPress={() => setOffset((value) => value - reportPageSize)} />}
        {offset + reportPageSize <= 10000 && reports.length === reportPageSize && (
          <Action secondary label="Next page" onPress={() => setOffset((value) => value + reportPageSize)} />
        )}
        {result.kind === "success" && <Action secondary label="Refresh reports" onPress={retry} />}
      </ResponsiveGrid>
    </AppScreen>
  );
}
