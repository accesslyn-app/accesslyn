import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Action, Field, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { Choice, useReviewAction } from "@/components/scoring/ReviewUI";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { correctionFields, decisions, reconciliationAction, reconciliationProposal } from "@/services/facilityReconciliationService";

export default function ReconciliationProposalScreen() {
  const { profile } = useAuth();
  const { proposalId } = useLocalSearchParams<{ proposalId: string }>();
  const [decision, setDecision] = useState<typeof decisions[number]>("needs_revision");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const load = useCallback((signal: AbortSignal) => reconciliationProposal(proposalId, signal), [proposalId]);
  const { result, retry } = useBackendRequest(load);
  const action = useReviewAction(retry);
  const data = result.kind === "success" ? result.data : null;
  const isPublic = data?.proposal.before_snapshot.status === "verified";

  return <AppScreen admin title="Correction proposal" description="Compare the proposed revision and review the evidence before deciding.">
    {result.kind === "loading" && <ActivityIndicator />}
    {result.kind === "error" && <Notice error text={result.message} />}
    <Action secondary label="Refresh proposal" onPress={retry} />
    {action.notice}
    {data && <>
      <WorkspaceLink href={{ pathname: "/facility-reconciliation/cases/[caseId]", params: { caseId: data.case.id } }}
        label="Back to case and evidence" />
      <AppCard title={`Revision ${data.proposal.revision} · ${data.decision?.decision.replaceAll("_", " ") ?? "proposed"}`}>
        <Text style={styles.body}>Facility version · {data.proposal.expected_facility_version}</Text>
        <Text style={styles.body}>Case status · {data.case.status.replaceAll("_", " ")}</Text>
        <Text style={styles.body}>{data.proposal.reason}</Text>
        {correctionFields.filter(field => field in data.proposal.proposed_changes).map(field =>
          <View key={field} style={styles.row}>
            <Text style={[styles.body, { flexBasis: 230 }]}>Before {field} · {String(data.proposal.before_snapshot[field] ?? "Empty")}</Text>
            <Text style={[styles.body, { flexBasis: 230 }]}>Proposed {field} · {String(data.proposal.proposed_changes[field] ?? "Empty")}</Text>
          </View>)}
        {data.decision && <Text style={styles.body}>Reviewer {data.decision.reviewer_id} · {data.decision.reason}</Text>}
      </AppCard>
      {data.case.status === "proposed" && !data.decision && <AppCard title="Independent review">
        {profile?.id === data.proposal.proposed_by ? <Notice text="A different administrator must review this proposal." /> : <>
        <Choice label="Decision" value={decision} options={decisions} onChange={setDecision} />
        <Field label="Review reason" value={reason} onChangeText={setReason} multiline maxLength={1000} />
        {!!reason.trim() && <Action label="Save review decision" busy={action.busy} onPress={() => void action.run(
          signal => reconciliationAction(`proposals/${proposalId}/decision`, {
            expected_version: data.case.version, decision, reason,
          }, signal),
        )} />}
        </>}
      </AppCard>}
      {data.case.status === "approved" && data.decision?.decision === "approved" && <AppCard title="Apply approved correction">
        <Text style={styles.body}>{isPublic ? "This correction updates a public directory entry." : "This correction updates a hidden directory entry."}</Text>
        <Action secondary compact selected={confirmed} label={isPublic ? "Confirm public directory correction" : "Confirm directory correction"}
          onPress={() => setConfirmed(!confirmed)} />
        {confirmed && <Action label="Apply approved correction" busy={action.busy} onPress={() => void action.run(
          signal => reconciliationAction(`proposals/${proposalId}/apply`, {
            expected_version: data.case.version, confirmed: true, confirmed_public_change: isPublic,
          }, signal), "Correction applied. Return to the case to verify it.",
        )} />}
      </AppCard>}
    </>}
  </AppScreen>;
}
