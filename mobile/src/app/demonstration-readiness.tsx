import { useCallback, useState } from "react";
import { Text } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { FindingsList, LoadState, MetricSummary, PageControls, readable } from "@/components/scoring/ReconciliationAnalyticsUI";
import { useReviewAction } from "@/components/scoring/ReviewUI";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadReadiness, loadReport, loadReports, saveReadiness, type Readiness } from "@/services/reconciliationReadinessService";

export function ReadinessSummary({ value }: { value: Readiness }) {
  return <>
    <AppCard title={readable(value.status)}>
      <Text style={styles.body}>{value.policy_version} · {value.calculated_at}</Text>
      <Text style={styles.link}>Readiness blockers</Text>
      <FindingsList findings={value.blockers} />
    </AppCard>
    <MetricSummary metrics={value.reconciliation_metrics} />
    <AppCard title="Consistency findings">
      <FindingsList findings={value.findings} />
    </AppCard>
  </>;
}

function ReportDetail({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadReport(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  return <>
    <LoadState result={result} retry={retry} />
    {result.kind === "success" && <>
      {result.data.stale && <Notice text="Saved report inputs are stale. Refresh the current assessment." />}
      <Text selectable style={styles.body}>SHA-256 · {result.data.manifest_sha256}</Text>
      <ReadinessSummary value={result.data.manifest} />
    </>}
  </>;
}

export default function DemonstrationReadiness() {
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState("");
  const preview = useBackendRequest(loadReadiness);
  const historyLoad = useCallback((signal: AbortSignal) => loadReports(offset, signal), [offset]);
  const history = useBackendRequest(historyLoad);
  const save = useReviewAction(history.retry, "Assessment inputs changed. Refresh the current assessment.");
  const assessment = preview.result.kind === "success" ? preview.result.data : null;

  return <AppScreen admin title="Demonstration readiness" description="Review internal acceptance and integrity evidence.">
    <WorkspaceLink href="/facility-reconciliation/analytics" label="Reconciliation analytics" />
    <Action secondary label="Refresh current assessment" onPress={preview.retry} />
    <LoadState result={preview.result} retry={preview.retry} />
    {assessment && <>
      <ReadinessSummary value={assessment} />
      {save.notice}
      <Action label="Save readiness report" busy={save.busy}
        onPress={() => void save.run(signal => saveReadiness(assessment, signal), "Readiness report saved.")} />
    </>}
    <AppCard title="Saved readiness reports">
      <LoadState result={history.result} retry={history.retry} />
      {history.result.kind === "success" && <>
        {!history.result.data.data.length && <Text style={styles.body}>No saved reports on this policy.</Text>}
        {history.result.data.data.map(item => <Action key={item.id} secondary label={`View report · ${item.created_at}`}
          onPress={() => setSelected(item.id)} />)}
        <PageControls offset={offset} next={history.result.data.data.length === 20} onChange={setOffset} />
      </>}
    </AppCard>
    {selected !== "" && <ReportDetail key={selected} id={selected} />}
  </AppScreen>;
}
