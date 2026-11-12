import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Action, Field, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { Choice } from "@/components/scoring/ReviewUI";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { priorities, reconciliationCases, reconciliationMetrics, statuses } from "@/services/facilityReconciliationService";

export default function ReconciliationQueue() {
  const [status, setStatus] = useState<(typeof statuses)[number] | "all">("all");
  const [priority, setPriority] = useState<(typeof priorities)[number] | "all">("all");
  const [owner, setOwner] = useState("");
  const [facility, setFacility] = useState("");
  const [finding, setFinding] = useState("");
  const [filters, setFilters] = useState("");
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => {
    const query = new URLSearchParams(filters);
    query.set("offset", String(offset));
    return reconciliationCases(query.toString(), signal);
  }, [filters, offset]);
  const { result, retry } = useBackendRequest(load);
  const metrics = useBackendRequest(reconciliationMetrics);

  function search() {
    const query = new URLSearchParams();
    if (status !== "all") query.set("status", status);
    if (priority !== "all") query.set("priority", priority);
    if (owner.trim()) query.set("assigned_to", owner.trim());
    if (facility.trim()) query.set("facility_id", facility.trim());
    if (finding.trim()) query.set("source_finding_id", finding.trim());
    setOffset(0);
    if (query.toString() === filters) retry();
    else setFilters(query.toString());
  }

  return <AppScreen admin title="Facility reconciliation" description="Investigate quality findings and track evidence-backed directory corrections.">
    <WorkspaceLink href="/facility-quality" label="Browse source quality findings" />
    <WorkspaceLink href="/facility-reconciliation/analytics" label="Reconciliation analytics" />
    <AppCard title="Case metrics">
      {metrics.result.kind === "loading" && <ActivityIndicator />}
      {metrics.result.kind === "error" && <Notice error text={metrics.result.message} />}
      {metrics.result.kind === "success" && <View style={styles.row}>
        {Object.entries(metrics.result.data.by_status).map(([label, count]) =>
          <Text key={label} style={styles.body}>{label.replaceAll("_", " ")} · {count}</Text>)}
        {Object.entries(metrics.result.data.by_priority).map(([label, count]) =>
          <Text key={label} style={styles.body}>{label} · {count}</Text>)}
        {!Object.keys(metrics.result.data.by_status).length && <Text style={styles.body}>No cases recorded.</Text>}
      </View>}
      <Action secondary label="Refresh metrics" onPress={metrics.retry} />
    </AppCard>
    <AppCard title="Filter cases">
      <Choice label="Status" value={status} options={["all", ...statuses]} onChange={setStatus} />
      <Choice label="Priority" value={priority} options={["all", ...priorities]} onChange={setPriority} />
      <Field label="Investigator ID" value={owner} onChangeText={setOwner} autoCapitalize="none" />
      <Field label="Facility ID" value={facility} onChangeText={setFacility} autoCapitalize="none" />
      <Field label="Finding ID" value={finding} onChangeText={setFinding} autoCapitalize="none" />
      <Action label="Apply filters" onPress={search} />
    </AppCard>
    <AppCard title="Cases">
      {result.kind === "loading" && <ActivityIndicator />}
      {result.kind === "error" && <Notice error text={result.message} />}
      {result.kind === "success" && <>
        {!result.data.data.length && <Text style={styles.body}>No cases match these filters.</Text>}
        {result.data.data.map(item => <WorkspaceLink key={item.id}
          href={{ pathname: "/facility-reconciliation/cases/[caseId]", params: { caseId: item.id } }}
          label={`${item.priority} · ${item.status.replaceAll("_", " ")} · ${item.id.slice(0, 8)}`} />)}
        {offset > 0 && <Action secondary label="Previous cases" onPress={() => setOffset(offset - 20)} />}
        {result.data.data.length === 20 && offset < 10000 &&
          <Action secondary label="More cases" onPress={() => setOffset(offset + 20)} />}
      </>}
    </AppCard>
  </AppScreen>;
}
