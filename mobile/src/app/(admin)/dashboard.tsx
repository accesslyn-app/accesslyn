import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadPublicationCount } from "@/services/publicationService";
import { loadDashboard } from "@/services/moderationService";

export default function Dashboard() {
  const { result, retry } = useBackendRequest(loadDashboard);
  const { result: publication, retry: refreshPublications } = useBackendRequest(loadPublicationCount);
  useFocusEffect(useCallback(() => { retry(); refreshPublications(); }, [retry, refreshPublications]));
  const counts = result.kind === "success" ? result.data : null;
  return (
    <AppScreen admin title="Admin Overview" description="Track community submissions and review pending accessibility reports.">
      <AppCard title="Moderation summary">
        {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading moderation summary" />}
        {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry summary" onPress={retry} /></>}
        {counts && <View style={styles.row}>
          {([
            ["Total reports", counts.total_reports], ["Pending", counts.pending_reports],
            ["Verified", counts.verified_reports], ["Rejected", counts.rejected_reports],
            ["Facility records", counts.total_facilities],
          ] as const).map(([label, value]) => (
            <View key={label} style={styles.control}><Text style={styles.body}>{label}</Text><Text style={styles.link}>{value}</Text></View>
          ))}
        </View>}
      </AppCard>
      <AppCard title="Accessibility publication">
        {publication.kind === "success" && <Text style={styles.body}>Awaiting a decision: {publication.data.total}</Text>}
        {publication.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading publication count" />}
        {publication.kind === "error" && <><Notice error text={publication.message} /><Action secondary label="Retry publication count" onPress={refreshPublications} /></>}
        <View style={styles.row}>
          <WorkspaceLink href="/publication-queue" label="Publication queue" />
          <WorkspaceLink href="/publication-history" label="Publication history" />
        </View>
      </AppCard>
      <AppCard title="Your review workspace">
        <View style={styles.row}>
          <WorkspaceLink href="/(admin)/review-reports" label="Review reports" />
          <WorkspaceLink href="/(admin)/manage-facilities" label="Manage facilities" />
          <WorkspaceLink href="/ontology-evaluations" label="Ontology evaluations" />
          <WorkspaceLink href="/integration-acceptance" label="Integration acceptance and demonstration readiness" />
          <WorkspaceLink href="/facility-quality" label="Facility data quality" />
          <WorkspaceLink href="/facility-reconciliation" label="Facility reconciliation" />
          <WorkspaceLink href="/demonstration-readiness" label="Demonstration readiness" />
          <WorkspaceLink href="/remediation-analytics" label="Remediation analytics" />
          <WorkspaceLink href="/internal-readiness" label="Internal readiness" />
          <WorkspaceLink href="/remediations" label="Remediation tracker" />
      <WorkspaceLink href="/scoring-reviews" label="Scoring quality reviews" />
      <WorkspaceLink href="/accessibility-scoring" label="Internal accessibility scoring" />
          <WorkspaceLink href="/verification-automation" label="Verification automation" />
        </View>
      </AppCard>
    </AppScreen>
  );
}
