import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { measurements } from "@/services/facilityService";
import { reportFeatureLabel } from "@/services/reportService";
import {
  assessmentLabels, assessmentPageSize, loadAssessment, loadAssessments, runAssessment,
} from "@/services/verificationService";

function describeMeasurements(values: Record<string, unknown>) {
  return Object.entries(measurements).flatMap(([key, [label, unit]]) =>
    typeof values[key] === "number" ? [`${label} ${values[key]} ${unit}`] : [],
  ).join(", ") || "No measurements available";
}

function presence(value: boolean | null) {
  return value === null ? "Unknown" : value ? "Present" : "Absent";
}

export function AssessmentDetails({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadAssessment(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  if (result.kind === "loading") return <Text style={styles.body}>Loading assessment…</Text>;
  if (result.kind === "error") return <>
    <Notice error text="Could not load assessment details." />
    <Action secondary label="Retry assessment details" onPress={retry} />
  </>;
  const { result: assessment, input_snapshot: evidence, stale } = result.data;
  return <>
    <Text style={styles.body}>{assessmentLabels[assessment.outcome]}</Text>
    {stale && <Notice text="Stale assessment. Evidence or rule versions have changed." />}
    <Text style={styles.body}>Report at assessment · {evidence.status} · {presence(evidence.is_available)}</Text>
    <Text style={styles.body}>{describeMeasurements(evidence.measurements)}</Text>
    <Text style={styles.body}>Published baseline · {evidence.published ? presence(evidence.published.is_available) : "Unavailable"}</Text>
    {evidence.published && <Text style={styles.body}>
      {describeMeasurements(evidence.published.measurements)} · {new Date(evidence.published.published_at).toLocaleString()}
    </Text>}
    <Text style={styles.body}>{evidence.image_ids.length} attached photos · {evidence.analyses.length} completed analyses used</Text>
    {evidence.analyses.map((analysis) => <View key={analysis.job_id}>
      <Text style={styles.body}>
        {analysis.model_id === "accesslyn-mock" ? "Mock AI" : analysis.model_id} {analysis.model_version} · {analysis.prompt_version}
      </Text>
      {analysis.findings.map((finding, index) => <Text style={styles.body} key={index}>
        {reportFeatureLabel(finding.feature_type)} · {finding.visual_presence.replaceAll("_", " ")}
        {finding.limitations.length > 0 && ` · ${finding.limitations.map((code) => code.replaceAll("_", " ")).join(", ")}`}
      </Text>)}
    </View>)}
    <Text style={styles.body}>Ontology {assessment.ontology_version} · Rules {assessment.catalog_version} · Engine {assessment.engine_version}</Text>
    {assessment.reasons.map((reason, index) => <Text style={styles.body} key={`${reason.code}-${index}`}>
      {reason.code} · {reason.message}
    </Text>)}
    {assessment.evaluations.map((rule) => <View key={`${rule.rule_id}-${rule.rule_version}`}>
      <Text style={styles.body}>{rule.rule_status === "demonstration_only" ? "Demo rule" : "Provisional rule"} · {rule.outcome}</Text>
      <Text style={styles.body}>{rule.rule_id} {rule.rule_version} · {rule.explanation}</Text>
      {rule.source && <Text style={styles.body}>{rule.source.title} · {rule.source.section}</Text>}
    </View>)}
  </>;
}

export function VerificationAssessment({ reportId }: { reportId: string }) {
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const attempt = useRef<AbortController | null>(null);
  const load = useCallback((signal: AbortSignal) => loadAssessments(reportId, offset, signal), [reportId, offset]);
  const { result, retry } = useBackendRequest(load);

  useEffect(() => () => attempt.current?.abort(), []);

  async function run() {
    if (attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    setMessage(undefined);
    try {
      const receipt = await runAssessment(reportId, controller.signal);
      if (controller.signal.aborted) return;
      setSelected(receipt.assessment_id);
      setRevision((value) => value + 1);
      setMessage({ text: receipt.reused ? "Evidence is unchanged. Opened the existing assessment." : "Assessment saved." });
      if (offset) setOffset(0);
      else retry();
    } catch {
      if (!controller.signal.aborted) setMessage({ error: true, text: "Could not run the assessment. Try again." });
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <AppCard title="Verification assessment">
    <Text style={styles.body}>Advisory only. Review the evidence before making a moderation or publication decision.</Text>
    {message && <Notice text={message.text} error={message.error} />}
    {result.kind === "loading" && <Text style={styles.body}>Loading assessment history…</Text>}
    {result.kind === "error" && <>
      <Notice error text="Assessment history is unavailable." />
      <Action secondary label="Retry assessment history" onPress={retry} />
    </>}
    {result.kind === "success" && <>
      {result.data.can_run
        ? <Action secondary label="Run assessment" busy={busy} onPress={() => void run()} />
        : <Text style={styles.body}>New assessments require server configuration.</Text>}
      {!result.data.data.length && <Text style={styles.body}>No assessments yet.</Text>}
      {result.data.data.map((item) => <Action key={item.id} secondary
        label={`${assessmentLabels[item.outcome]} · ${new Date(item.created_at).toLocaleString()}${item.stale ? " · Stale" : ""}`}
        onPress={() => { setSelected(item.id); setRevision((value) => value + 1); }} />)}
      <ResponsiveGrid>
        {offset > 0 && <Action secondary label="Newer assessments" onPress={() => setOffset(offset - assessmentPageSize)} />}
        {result.data.data.length === assessmentPageSize &&
          <Action secondary label="Older assessments" onPress={() => setOffset(offset + assessmentPageSize)} />}
      </ResponsiveGrid>
    </>}
    {selected && <AssessmentDetails id={selected} key={`${selected}-${revision}`} />}
  </AppCard>;
}
