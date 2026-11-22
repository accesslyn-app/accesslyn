import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, Text } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { palette } from "@/constants/accesslyn";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadReviewQueue, reviewPageSize, type QueueStatus } from "@/services/moderationService";
import { reportFeatureLabel, reportStatuses } from "@/services/reportService";

const filters = ["pending", "verified", "rejected"] as const;

export default function ReviewReports() {
  const [status, setStatus] = useState<QueueStatus>("pending");
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => loadReviewQueue(status, offset, signal), [status, offset]);
  const { result, retry } = useBackendRequest(load);
  useFocusEffect(useCallback(() => { retry(); }, [retry]));
  const reports = result.kind === "success" ? result.data.data : [];

  return (
    <AppScreen admin title="Review Reports" description="Review private observations and supporting evidence before deciding a report.">
      <ResponsiveGrid minItemWidth={120} maxColumns={3}>{filters.map((filter) => (
        <Pressable key={filter} accessibilityRole="button" accessibilityState={{ selected: filter === status }}
          style={[styles.control, { alignItems: "center", minHeight: 52 }, filter === status && { backgroundColor: palette.mint }]}
          onPress={() => { setStatus(filter); setOffset(0); }}>
          <Text style={styles.link}>{reportStatuses[filter]}</Text>
        </Pressable>
      ))}</ResponsiveGrid>
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading review queue" />}
      {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry queue" onPress={retry} /></>}
      {result.kind === "success" && reports.length === 0 && (
        <EmptyState title="No reports on this page" description={`There are no ${status} reports to show here.`} />
      )}
      {reports.map((report) => (
        <AppCard key={report.id} title={report.facility_name || "Facility unavailable"}>
          <Text style={styles.body}>{reportFeatureLabel(report.feature_type)} · {reportStatuses[report.status]}</Text>
          <Text style={styles.body}>{new Date(report.created_at).toLocaleDateString()} · {report.image_count} photo(s)</Text>
          <WorkspaceLink href={{ pathname: "/review-reports/[id]", params: { id: report.id } }} label="Open report for review" />
        </AppCard>
      ))}
      <ResponsiveGrid>
        {offset > 0 && <Action secondary label="Previous page" onPress={() => setOffset((value) => value - reviewPageSize)} />}
        {offset + reviewPageSize <= 10000 && reports.length === reviewPageSize && (
          <Action secondary label="Next page" onPress={() => setOffset((value) => value + reviewPageSize)} />
        )}
        {result.kind === "success" && <Action secondary label="Refresh queue" onPress={retry} />}
      </ResponsiveGrid>
    </AppScreen>
  );
}
