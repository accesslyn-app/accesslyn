import { ActivityIndicator, Text, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import type { Findings, Metrics, Ratio } from "@/services/reconciliationReadinessService";

export const readable = (value: string) => value.replaceAll("_", " ");
export function RatioText({ label, ratio }: { label: string; ratio: Ratio }) {
  return <Text style={styles.body}>{label} · {ratio.value === null ? "Unavailable" :
    `${(ratio.value * 100).toFixed(1)}% (${ratio.numerator}/${ratio.denominator})`}</Text>;
}
export function MetricSummary({ metrics }: { metrics: Metrics }) {
  return <AppCard title="Reconciliation performance">
    <View style={styles.row}>
      <Text style={styles.link}>Open · {metrics.open_cases}</Text>
      <Text style={styles.link}>Awaiting review · {metrics.awaiting_review}</Text>
      <Text style={styles.link}>Approved, unapplied · {metrics.approved_unapplied}</Text>
      <Text style={styles.link}>Awaiting verification · {metrics.awaiting_verification}</Text>
      <Text style={styles.link}>Verified · {metrics.verified_cases}</Text>
      <Text style={styles.link}>Closed distinct · {metrics.closed_distinct}</Text>
    </View>
    <Text style={styles.body}>{metrics.eligible_cases} eligible cases · {metrics.proposal_count} proposals · {metrics.rejected_proposals} rejected proposals</Text>
    <RatioText label="Completion" ratio={metrics.completion_rate} />
    <RatioText label="Rework" ratio={metrics.rework_rate} />
    <RatioText label="Application failures" ratio={metrics.application_failure_rate} />
    <RatioText label="Overdue" ratio={metrics.overdue_rate} />
    <Text style={styles.body}>Median resolution · {metrics.median_resolution_hours === null ? "Unavailable" : `${metrics.median_resolution_hours.toFixed(1)} hours`}</Text>
    {Object.entries({ Status: metrics.by_status, Priority: metrics.by_priority, Investigator: metrics.by_investigator, Aging: metrics.by_age_level }).map(([label, values]) =>
      <Text key={label} style={styles.body}>{label} · {Object.entries(values).map(([key, value]) => `${readable(key)} ${value}`).join(" · ") || "No cases"}</Text>)}
  </AppCard>;
}
export function CaseLink({ id, label }: { id: string; label: string }) {
  return <WorkspaceLink href={{ pathname: "/facility-reconciliation/cases/[caseId]", params: { caseId: id } }} label={label} />;
}
export function FindingsList({ findings }: { findings: Findings[] }) {
  return findings.length ? <>{findings.map((item, index) =>
    <View key={`${item.code}-${item.source}-${index}`} style={{ gap: 4 }}>
      <Text style={styles.link}>{readable(item.code)} · {item.severity}</Text>
      {item.explanation && <Text style={styles.body}>{item.explanation}</Text>}
      <Text selectable style={styles.body}>{item.source}</Text>
    </View>)}</> : <Text style={styles.body}>No findings.</Text>;
}
export function LoadState({ result, retry }: {
  result: { kind: "loading" | "success" } | { kind: "error"; message: string };
  retry: () => void;
}) {
  if (result.kind === "loading") return <ActivityIndicator />;
  if (result.kind === "error") return <>
    <Notice error text={result.message} />
    <Action secondary label="Retry" onPress={retry} />
  </>;
  return null;
}
export function PageControls({ offset, next, onChange }: {
  offset: number; next: boolean; onChange: (offset: number) => void;
}) {
  return <View style={styles.row}>
    {offset > 0 && <Action secondary compact label="Previous page" onPress={() => onChange(offset - 20)} />}
    {next && offset < 10000 && <Action secondary compact label="Next page" onPress={() => onChange(offset + 20)} />}
  </View>;
}
