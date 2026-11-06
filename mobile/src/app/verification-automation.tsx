import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { AssessmentDetails } from "@/components/reports/VerificationAssessment";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { enqueueVerificationBatch, loadAutomation, loadVerificationJob, queueStates, stateLabels } from "@/services/verificationAutomationService";

function JobDetails({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadVerificationJob(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  return <AppCard title="Job details">
    {result.kind === "loading" && <Text style={styles.body}>Loading job…</Text>}
    {result.kind === "error" && <>
      <Notice error text={result.message} />
      <Action secondary label="Retry job details" onPress={retry} />
    </>}
    {result.kind === "success" && <>
      <Text style={styles.body}>{stateLabels[result.data.status]} · Attempt {result.data.attempt_count} of {result.data.max_attempts}</Text>
      <Text style={styles.body}>Created {new Date(result.data.created_at).toLocaleString()}</Text>
      {result.data.error_code && <Text style={styles.body}>Failure · {result.data.error_code.replaceAll("_", " ")}</Text>}
      {result.data.status === "queued" && <Text style={styles.body}>Available {new Date(result.data.available_at).toLocaleString()}</Text>}
      <WorkspaceLink href={{ pathname: "/review-reports/[id]", params: { id: result.data.report_id } }} label="Open source report" />
      {result.data.assessment_id && <AssessmentDetails id={result.data.assessment_id} />}
    </>}
  </AppCard>;
}

function Automation() {
  const [offset, setOffset] = useState(0);
  const [batchOffset, setBatchOffset] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const attempt = useRef<AbortController | null>(null);
  const load = useCallback((signal: AbortSignal) => loadAutomation(offset, signal), [offset]);
  const { result, retry } = useBackendRequest(load);
  useEffect(() => () => attempt.current?.abort(), []);

  async function enqueue() {
    if (attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    setNotice(undefined);
    try {
      const batch = await enqueueVerificationBatch(batchOffset, controller.signal);
      if (controller.signal.aborted) return;
      setNotice({ text: `Queued ${batch.enqueued_count}. Skipped ${batch.skipped_count}.` });
      if (offset) setOffset(0);
      else retry();
    } catch (error) {
      if (!controller.signal.aborted) setNotice({ error: true, text: error instanceof Error ? error.message : "Could not queue the batch." });
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <>
    <AppCard title="Verification worker · Dry-run">
      <Text style={styles.body}>Jobs create advisory assessments. Moderation and publication require separate decisions.</Text>
      <Action secondary label="Refresh automation" onPress={() => { retry(); setRevision((value) => value + 1); }} />
      {notice && <Notice text={notice.text} error={notice.error} />}
      {result.kind === "loading" && <Text style={styles.body}>Loading automation…</Text>}
      {result.kind === "error" && <Notice error text={result.message} />}
      {result.kind === "success" && <>
        <View style={styles.row}>
          {queueStates.map((state) => <Text key={state} style={styles.body}>{stateLabels[state]}: {result.data.summary[state]}</Text>)}
        </View>
        <Text style={styles.body}>Last completion: {result.data.summary.last_completed_at ? new Date(result.data.summary.last_completed_at).toLocaleString() : "None yet"}</Text>
        <Text style={styles.body}>Success rate over 24 hours: {result.data.summary.success_rate_24h === null ? "No terminal jobs" : `${result.data.summary.success_rate_24h}%`}</Text>
        {result.data.summary.enqueue_configured ? <>
          <Text style={styles.body}>Candidate batch {batchOffset / 25 + 1} · Up to 25 reports</Text>
          <View style={styles.row}>
            <Action secondary label="Enqueue advisory batch" busy={busy} onPress={() => void enqueue()} />
            {batchOffset > 0 && <Action secondary label="Previous candidate batch" busy={busy} onPress={() => setBatchOffset(batchOffset - 25)} />}
            {batchOffset < 10000 && <Action secondary label="Next candidate batch" busy={busy} onPress={() => setBatchOffset(batchOffset + 25)} />}
          </View>
        </> : <Text style={styles.body}>Batch enqueue requires server configuration.</Text>}
      </>}
    </AppCard>
    {result.kind === "success" && <AppCard title="Recent verification jobs">
      {!result.data.jobs.length && <Text style={styles.body}>No jobs on this page.</Text>}
      {result.data.jobs.map((job) => <Action secondary key={job.id}
        label={`${stateLabels[job.status]} · ${job.report_id.slice(0, 8)} · ${new Date(job.created_at).toLocaleString()}`}
        onPress={() => { setSelected(job.id); setRevision((value) => value + 1); }} />)}
      <View style={styles.row}>
        {offset > 0 && <Action secondary label="Newer jobs" onPress={() => setOffset(offset - 20)} />}
        {result.data.jobs.length === 20 && offset < 10000 && <Action secondary label="Older jobs" onPress={() => setOffset(offset + 20)} />}
      </View>
    </AppCard>}
    {selected && <JobDetails id={selected} key={`${selected}-${revision}`} />}
  </>;
}

export default function VerificationAutomation() {
  return <AppScreen admin title="Verification automation" description="Monitor background advisory assessments.">
    <WorkspaceLink href="/(admin)/dashboard" label="Back to dashboard" />
    <Automation />
  </AppScreen>;
}
