import { useCallback, useState } from "react";
import { Text } from "react-native";
import { Action, Field } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { CaseLink, FindingsList, LoadState, MetricSummary, PageControls, readable } from "@/components/scoring/ReconciliationAnalyticsUI";
import { Choice } from "@/components/scoring/ReviewUI";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { priorities, statuses } from "@/services/facilityReconciliationService";
import { loadAging, loadAnalytics, loadConsistency } from "@/services/reconciliationReadinessService";

const fields = {
  facility_id: "Facility ID", assigned_to: "Investigator ID", rule_code: "Quality finding type",
  created_from: "Created from (UTC, inclusive)", created_before: "Created before (UTC, exclusive)",
};
const outcomes = ["all", "approved", "rejected", "needs_revision", "verified", "unverified"] as const;

export default function ReconciliationAnalytics() {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<typeof statuses[number] | "all">("all");
  const [priority, setPriority] = useState<typeof priorities[number] | "all">("all");
  const [outcome, setOutcome] = useState<typeof outcomes[number]>("all");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [findingOffset, setFindingOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => loadAnalytics(query, signal), [query]);
  const ageLoad = useCallback((signal: AbortSignal) => {
    const params = new URLSearchParams(query);
    params.set("offset", String(offset));
    return loadAging(params.toString(), signal);
  }, [query, offset]);
  const consistencyLoad = useCallback((signal: AbortSignal) => loadConsistency(findingOffset, signal), [findingOffset]);
  const metrics = useBackendRequest(load);
  const aging = useBackendRequest(ageLoad);
  const findings = useBackendRequest(consistencyLoad);

  function applyFilters() {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...draft, status, priority, outcome })) {
      if (value.trim() && value !== "all") params.set(key, value.trim());
    }
    setOffset(0);
    if (query === params.toString()) {
      metrics.retry();
      aging.retry();
    }
    setQuery(params.toString());
  }

  return <AppScreen admin title="Reconciliation analytics" description="Track correction throughput, aging, and consistency.">
    <WorkspaceLink href="/facility-reconciliation" label="Reconciliation queue" />
    <WorkspaceLink href="/facility-reconciliation/escalations" label="Escalation history" />
    <WorkspaceLink href="/demonstration-readiness" label="Demonstration readiness" />
    <AppCard title="Reporting filters">
      <Choice label="Status" options={["all", ...statuses]} value={status} onChange={setStatus} />
      <Choice label="Priority" options={["all", ...priorities]} value={priority} onChange={setPriority} />
      <Choice label="Outcome" options={outcomes} value={outcome} onChange={setOutcome} />
      {Object.entries(fields).map(([key, label]) => <Field key={key} label={label} value={draft[key] ?? ""}
        autoCapitalize="none" placeholder={key.startsWith("created_") ? "2026-11-12T00:00:00Z" : undefined}
        onChangeText={value => setDraft(previous => ({ ...previous, [key]: value }))} />)}
      <Action label="Apply reporting filters" onPress={applyFilters} />
    </AppCard>
    <LoadState result={metrics.result} retry={metrics.retry} />
    {metrics.result.kind === "success" && <>
      <Text style={styles.body}>{metrics.result.data.policy_version} · {metrics.result.data.evaluated_at}</Text>
      <MetricSummary metrics={metrics.result.data.metrics} />
    </>}
    <AppCard title="Case aging">
      <LoadState result={aging.result} retry={aging.retry} />
      {aging.result.kind === "success" && <>
        {!aging.result.data.total && <Text style={styles.body}>No matching cases.</Text>}
        {aging.result.data.data.map(item => <CaseLink key={item.id} id={item.id}
          label={`${item.facility_name} · ${item.priority} · ${readable(item.level)} · ${item.age_days.toFixed(1)} days${item.overdue_stage ? ` · ${readable(item.overdue_stage)}` : ""}`} />)}
        <PageControls offset={offset} next={offset + 20 < aging.result.data.total} onChange={setOffset} />
      </>}
    </AppCard>
    <AppCard title="Post-correction consistency">
      <Action secondary label="Refresh consistency checks" onPress={findings.retry} />
      <LoadState result={findings.result} retry={findings.retry} />
      {findings.result.kind === "success" && <>
        <FindingsList findings={findings.result.data.data} />
        <PageControls offset={findingOffset} next={findingOffset + 20 < findings.result.data.total} onChange={setFindingOffset} />
      </>}
    </AppCard>
  </AppScreen>;
}
