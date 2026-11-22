import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { AssessmentDetails } from "@/components/reports/VerificationAssessment";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { enqueueVerificationBatch, runNextVerificationJob, loadAutomation, loadJobEvents, loadVerificationJob, queueStates, retryVerificationJob, stateLabels } from "@/services/verificationAutomationService";

function JobDetails({ id, onSelect, canRecover }: { id: string; onSelect: (id: string) => void; canRecover: boolean }) {
  const [offset, setOffset] = useState(0);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const action = useRef<AbortController | null>(null);
  useEffect(() => () => action.current?.abort(), []);
  const eventLoad = useCallback((signal: AbortSignal) => loadJobEvents(id, offset, signal), [id, offset]);
  const { result: events, retry: refreshEvents } = useBackendRequest(eventLoad);
  const recovered = events.kind === "success" && events.data.data.some((event) => event.details.replacement_id);

  async function recover() {
    if (!reason.trim() || action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    setError(false);
    try {
      const saved = await retryVerificationJob(id, reason.trim(), controller.signal);
      if (!controller.signal.aborted) onSelect(saved.new_job_id);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      action.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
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
      {result.data.retry_of_job_id && <Action secondary label="Open original job" onPress={() => onSelect(result.data.retry_of_job_id!)} />}
      {canRecover && result.data.status === "dead_letter" && !result.data.retry_of_job_id && !recovered &&
        events.kind === "success" && offset === 0 && <>
        <TextInput accessibilityLabel="Recovery reason" placeholder="Reason for retry" value={reason}
          onChangeText={setReason} maxLength={300} editable={!busy && !confirm} style={styles.control} />
        {confirm ? <>
          <Text style={styles.body}>Queue one recovery job and keep the original failure history?</Text>
          <Action label="Confirm retry" busy={busy} onPress={() => void recover()} />
          {!busy && <Action secondary label="Cancel retry" onPress={() => setConfirm(false)} />}
        </> : <Action secondary label="Review retry request" onPress={() => {
          setError(!reason.trim());
          if (reason.trim()) setConfirm(true);
        }} />}
        {error && <Notice error text={reason.trim() ? "Retry was rejected. Refresh and check whether this job has already been recovered." : "Enter a recovery reason."} />}
      </>}
      {result.data.assessment_id && <AssessmentDetails id={result.data.assessment_id} />}
    </>}
    <Text style={styles.link}>Execution history</Text>
    {events.kind === "loading" && <Text style={styles.body}>Loading execution events…</Text>}
    {events.kind === "error" && <Action secondary label="Retry execution history" onPress={refreshEvents} />}
    {events.kind === "success" && <>
      {!events.data.data.length && <Text style={styles.body}>No execution events on this page.</Text>}
      {events.data.data.map((event) => <View key={event.id}>
        <Text style={styles.body}>{event.action.replace(/^verification_/, "").replaceAll("_", " ")} · {new Date(event.created_at).toLocaleString()}</Text>
        {event.details.error_code && <Text style={styles.body}>{event.details.error_code.replaceAll("_", " ")}</Text>}
        {event.details.reason && <Text style={styles.body}>{event.details.reason}</Text>}
        {event.details.replacement_id && <Action secondary label="Open replacement job" onPress={() => onSelect(event.details.replacement_id!)} />}
      </View>)}
      <ResponsiveGrid>
        {offset > 0 && <Action secondary label="Newer execution events" onPress={() => setOffset(offset - 20)} />}
        {events.data.data.length === 20 && <Action secondary label="Older execution events" onPress={() => setOffset(offset + 20)} />}
      </ResponsiveGrid>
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

  async function runNext() {
    if (attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    setNotice(undefined);
    try {
      const outcome = await runNextVerificationJob(controller.signal);
      if (!controller.signal.aborted) {
        setNotice({ text: outcome.processed ? "Processed one job. Review its assessment or failure details below." : "No queued job is ready to process." });
        retry();
        setRevision((value) => value + 1);
      }
    } catch (error) {
      if (!controller.signal.aborted) setNotice({ error: true, text: error instanceof Error ? error.message : "Could not process the job." });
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
        {result.data.summary.execution_mode === "on_demand" ? <>
          <Text style={styles.body}>On-demand verification: run one queued job at a time. A permanent worker is not required.</Text>
          <Action label="Run next verification job" busy={busy} onPress={() => void runNext()} />
        </> : <Text style={styles.body}>Worker health: {result.data.summary.health} · Active workers: {result.data.summary.active_workers}</Text>}
        <Text style={styles.body}>Last heartbeat: {result.data.summary.last_heartbeat_at ? new Date(result.data.summary.last_heartbeat_at).toLocaleString() : "None yet"}</Text>
        <Text style={styles.body}>Ready: {result.data.metrics.ready} · Expired leases: {result.data.metrics.stale_leases}</Text>
        <Text style={styles.body}>Average job duration: {result.data.metrics.average_duration_seconds?.toFixed(1) ?? "—"} seconds</Text>
        <View style={styles.row}>
          {queueStates.map((state) => <Text key={state} style={styles.body}>{stateLabels[state]}: {result.data.summary[state]}</Text>)}
        </View>
        <Text style={styles.body}>Last completion: {result.data.summary.last_completed_at ? new Date(result.data.summary.last_completed_at).toLocaleString() : "None yet"}</Text>
        <Text style={styles.body}>Success rate over 24 hours: {result.data.metrics.terminal_success_rate === null ? "No terminal jobs" : `${result.data.metrics.terminal_success_rate}%`}</Text>
        {result.data.summary.enqueue_configured ? <>
          <Text style={styles.body}>Candidate batch {batchOffset / 25 + 1} · Up to 25 reports</Text>
          <ResponsiveGrid>
            <Action secondary label="Enqueue advisory batch" busy={busy} onPress={() => void enqueue()} />
            {batchOffset > 0 && <Action secondary label="Previous candidate batch" busy={busy} onPress={() => setBatchOffset(batchOffset - 25)} />}
            {batchOffset < 10000 && <Action secondary label="Next candidate batch" busy={busy} onPress={() => setBatchOffset(batchOffset + 25)} />}
          </ResponsiveGrid>
        </> : <Text style={styles.body}>Batch enqueue requires server configuration.</Text>}
      </>}
    </AppCard>
    {result.kind === "success" && <AppCard title="Recent verification jobs">
      {!result.data.jobs.length && <Text style={styles.body}>No jobs on this page.</Text>}
      {result.data.jobs.map((job) => <Action secondary key={job.id}
        label={`${stateLabels[job.status]} · ${job.report_id.slice(0, 8)} · ${new Date(job.created_at).toLocaleString()}`}
        onPress={() => { setSelected(job.id); setRevision((value) => value + 1); }} />)}
      <ResponsiveGrid>
        {offset > 0 && <Action secondary label="Newer jobs" onPress={() => setOffset(offset - 20)} />}
        {result.data.jobs.length === 20 && offset < 10000 && <Action secondary label="Older jobs" onPress={() => setOffset(offset + 20)} />}
      </ResponsiveGrid>
    </AppCard>}
    {selected && <JobDetails id={selected} key={`${selected}-${revision}`}
      canRecover={result.kind === "success" && result.data.summary.enqueue_configured}
      onSelect={(jobId) => { setSelected(jobId); retry(); }} />}
  </>;
}

export default function VerificationAutomation() {
  return <AppScreen admin title="Verification automation" description="Monitor background advisory assessments.">
    <WorkspaceLink href="/(admin)/dashboard" label="Back to dashboard" />
    <Automation />
  </AppScreen>;
}
