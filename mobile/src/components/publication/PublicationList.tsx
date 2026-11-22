import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { Action, LoadingScreen, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadCandidates, loadPublicationHistory, publicationPageSize, type PublicationItem } from "@/services/publicationService";
import { reportFeatureLabel } from "@/services/reportService";
import { PublicationValues } from "./PublicationValues";

function List({ history }: { history: boolean }) {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => history
    ? loadPublicationHistory(offset, signal) : loadCandidates(offset, signal), [history, offset]);
  const { result, retry } = useBackendRequest<{ data: PublicationItem[] }>(load);
  useFocusEffect(useCallback(() => { retry(); }, [retry]));
  const items = result.kind === "success" ? result.data.data : [];

  return (
    <AppScreen admin title={history ? "Publication history" : "Publication queue"}
      description={history ? "Audit records of published and dismissed reports." : "Verified reports awaiting a separate publication decision."}>
      <ResponsiveGrid>
        <WorkspaceLink href="/(admin)/dashboard" label="Admin Overview" />
        <WorkspaceLink href={history ? "/publication-queue" : "/publication-history"} label={history ? "Publication queue" : "Publication history"} />
      </ResponsiveGrid>
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading publication records" />}
      {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry" onPress={retry} /></>}
      {result.kind === "success" && !items.length && <EmptyState title="No records on this page" description={history ? "Decisions will appear here." : "Verified reports awaiting publication will appear here."} />}
      {items.map((item) => (
        <AppCard key={item.report_id} title={item.facility_name}>
          <Text style={styles.body}>{reportFeatureLabel(item.feature_type)}</Text>
          {"action" in item ? <>
            <Text style={styles.body}>{item.action === "feature_published" ? "Published" : "Dismissed"} · {new Date(item.performed_at).toLocaleString()}</Text>
            <Text style={styles.body}>Report: {item.report_id}</Text>
            {item.performed_by && <Text style={styles.body}>Reviewer: {item.performed_by}</Text>}
            <Text style={styles.body}>Reason: {item.reason}</Text>
            <PublicationValues title="Previous values" values={item.previous_values} />
            {item.published_values && <PublicationValues title="Resulting values" values={item.published_values} />}
          </> : <>
            <Text style={styles.body}>{item.verified_at ? `Verified ${new Date(item.verified_at).toLocaleString()}` : "Verified · Date unavailable"}</Text>
            <WorkspaceLink href={{ pathname: "/publication-queue/[id]", params: { id: item.report_id } }} label="Preview publication" />
          </>}
        </AppCard>
      ))}
      <ResponsiveGrid>
        {offset > 0 && <Action secondary label="Previous page" onPress={() => setOffset((value) => value - publicationPageSize)} />}
        {offset + publicationPageSize <= 10000 && items.length === publicationPageSize && (
          <Action secondary label="Next page" onPress={() => setOffset((value) => value + publicationPageSize)} />
        )}
      </ResponsiveGrid>
    </AppScreen>
  );
}

export function PublicationList({ history = false }: { history?: boolean }) {
  const { loading } = useAuth();
  return loading ? <LoadingScreen /> : <List history={history} />;
}
