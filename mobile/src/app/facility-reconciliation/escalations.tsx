import { useCallback, useState } from "react";
import { Text } from "react-native";
import { Action, Field } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { CaseLink, LoadState, PageControls, readable } from "@/components/scoring/ReconciliationAnalyticsUI";
import { useReviewAction } from "@/components/scoring/ReviewUI";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { acknowledgeEscalation, evaluateEscalations, loadEscalations, type Escalation } from "@/services/reconciliationReadinessService";

function EscalationCard({ event, refresh }: { event: Escalation; refresh: () => void }) {
  const [reason, setReason] = useState("");
  const action = useReviewAction(refresh);
  return <AppCard title={`${event.level} · ${event.facility_name}`}>
    <CaseLink id={event.case_id} label={`Open case · ${readable(event.case_status)}`} />
    <Text style={styles.body}>{event.policy_version}</Text>
    <Text style={styles.body}>Threshold · {event.threshold_at}</Text>
    <Text style={styles.body}>Detected · {event.detected_at}</Text>
    {action.notice}
    {event.acknowledged_at ? <>
      <Text style={styles.body}>Acknowledged · {event.acknowledged_at}</Text>
      <Text style={styles.body}>{event.acknowledgment_reason}</Text>
    </> : <>
      <Field label="Acknowledgment reason" value={reason} onChangeText={setReason} maxLength={1000} multiline />
      {!!reason.trim() && <Action label="Acknowledge escalation" busy={action.busy}
        onPress={() => void action.run(signal => acknowledgeEscalation(event.id, reason, signal))} />}
    </>}
  </AppCard>;
}

export default function EscalationQueue() {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => loadEscalations(offset, signal), [offset]);
  const { result, retry } = useBackendRequest(load);
  const action = useReviewAction(retry);
  return <AppScreen admin title="Reconciliation escalations" description="Record overdue cases for administrator follow-up.">
    <WorkspaceLink href="/facility-reconciliation/analytics" label="Back to reconciliation analytics" />
    <Action label="Evaluate overdue cases" busy={action.busy}
      onPress={() => void action.run(evaluateEscalations, "Overdue cases evaluated.")} />
    {action.notice}
    <LoadState result={result} retry={retry} />
    {result.kind === "success" && <>
      {!result.data.total && <Text style={styles.body}>No escalation events recorded.</Text>}
      {result.data.data.map(event => <EscalationCard key={event.id} event={event} refresh={retry} />)}
      <PageControls offset={offset} next={offset + 20 < result.data.total} onChange={setOffset} />
    </>}
  </AppScreen>;
}
