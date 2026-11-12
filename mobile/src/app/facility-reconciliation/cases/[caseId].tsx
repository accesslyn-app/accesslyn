import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Action, Field, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { FacilityComparison } from "@/components/scoring/FacilityQualityUI";
import { Choice, useReviewAction } from "@/components/scoring/ReviewUI";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import {
  correctionFields, evidenceTypes, reconciliationAction, reconciliationCase, reconciliationEvents,
} from "@/services/facilityReconciliationService";

type Detail = Awaited<ReturnType<typeof reconciliationCase>>;
type EditableField = typeof correctionFields[number];

function Investigation({ data, refresh }: { data: Detail; refresh: () => void }) {
  const item = data.case;
  const { profile } = useAuth();
  const [assignee, setAssignee] = useState(item.assigned_to ?? "");
  const [evidenceType, setEvidenceType] = useState<typeof evidenceTypes[number]>("manual_inspection");
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");
  const [draft, setDraft] = useState<Partial<Record<EditableField, string>>>({});
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState("");
  const action = useReviewAction(refresh, "Case or source record changed. Refresh before continuing.");
  const investigating = item.status === "investigating" || item.status === "needs_revision";
  const version = { expected_version: item.version };

  function submitProposal() {
    const changes: Record<string, string | number | null> = {};
    for (const field of correctionFields) {
      const value = draft[field]?.trim();
      if (value === undefined || value === String(data.facility[field] ?? "")) continue;
      if (field === "latitude" || field === "longitude") {
        if (!value || !Number.isFinite(Number(value))) {
          setFormError("Enter a valid coordinate.");
          return;
        }
        changes[field] = Number(value);
      } else {
        changes[field] = value || (field === "description" ? null : "");
      }
    }
    if (!Object.keys(changes).length || !reason.trim()) {
      setFormError("Enter a correction and explain the reason.");
      return;
    }
    setFormError("");
    void action.run(signal => reconciliationAction(
      `cases/${item.id}/proposals`, { ...version, changes, reason }, signal,
    ));
  }

  return <AppCard title="Investigation">
    {action.notice}
    {formError !== "" && <Notice error text={formError} />}
    {(item.status === "open" || investigating) && <>
      <Field label="Assign administrator by profile ID" value={assignee} onChangeText={setAssignee} autoCapitalize="none" />
      {profile && <Action secondary label="Use my profile ID" onPress={() => setAssignee(profile.id)} />}
      <Action secondary label="Save investigator" busy={action.busy} onPress={() => void action.run(
        signal => reconciliationAction(`cases/${item.id}/assignment`, { ...version, assigned_to: assignee.trim() }, signal, "PATCH"),
      )} />
    </>}
    {investigating && <>
      <Choice label="Evidence type" value={evidenceType} options={evidenceTypes} onChange={setEvidenceType} />
      <Field label="Reference ID or title" value={reference} onChangeText={setReference} maxLength={200} />
      <Field label="Evidence description" value={description} onChangeText={setDescription} multiline maxLength={1000} />
      <Action secondary label="Save supporting evidence" busy={action.busy} onPress={() => void action.run(
        signal => reconciliationAction(`cases/${item.id}/evidence`, {
          ...version, evidence_type: evidenceType, reference: reference.trim(), description,
        }, signal),
      )} />
      <Text style={styles.body}>The assigned investigator submits each revision.</Text>
      {correctionFields.map(field => <View key={field} style={styles.row}>
        <Text style={[styles.body, { flexBasis: 220 }]}>Current {field} · {String(data.facility[field] ?? "Empty")}</Text>
        <View style={{ flexGrow: 1, flexBasis: 220 }}>
          <Field label={`Proposed ${field}`} value={draft[field] ?? String(data.facility[field] ?? "")}
            onChangeText={value => setDraft(previous => ({ ...previous, [field]: value }))} />
        </View>
      </View>)}
      <Field label="Correction or closure reason" value={reason} onChangeText={setReason} multiline maxLength={1000} />
      {data.evidence.length > 0 && item.assigned_to === profile?.id && <Action label="Submit correction for review" busy={action.busy} onPress={submitProposal} />}
      {item.status === "investigating" && data.candidate && data.evidence.length > 0 && !!reason.trim() &&
        <Action secondary label="Close as distinct facilities" busy={action.busy} onPress={() => void action.run(
          signal => reconciliationAction(`cases/${item.id}/close-distinct`, { ...version, reason }, signal),
        )} />}
    </>}
    {item.status === "applied" && <>
      <Field label="Verification notes" value={reason} onChangeText={setReason} multiline maxLength={1000} />
      {!!reason.trim() && <Action label="Verify correction and re-evaluate quality" busy={action.busy}
        onPress={() => void action.run(signal => reconciliationAction(
          `cases/${item.id}/verify`, { ...version, reason }, signal,
        ))} />}
    </>}
  </AppCard>;
}

function History({ caseId }: { caseId: string }) {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => reconciliationEvents(caseId, offset, signal), [caseId, offset]);
  const { result, retry } = useBackendRequest(load);
  return <AppCard title="Investigation and correction history">
    <Action secondary label="Refresh history" onPress={retry} />
    {result.kind === "loading" && <ActivityIndicator />}
    {result.kind === "error" && <Notice error text={result.message} />}
    {result.kind === "success" && <>
      {result.data.data.map(event => <View key={event.id} style={{ gap: 6 }}>
        <Text style={styles.link}>{event.event_type.replaceAll("_", " ")} · {event.new_status.replaceAll("_", " ")}</Text>
        <Text style={styles.body}>{event.created_at} · {event.actor_id}</Text>
        {event.details.reason && <Text style={styles.body}>{event.details.reason}</Text>}
        {event.details.before && event.details.after && <View style={styles.row}>
          <FacilityComparison label="Before correction" facility={event.details.before} version={event.details.before.management_version} />
          <FacilityComparison label="After correction" facility={event.details.after} version={event.details.after.management_version} />
        </View>}
        {event.details.run_id && <Text style={styles.body}>Quality run · {event.details.run_id}</Text>}
        {event.details.remaining_findings !== undefined &&
          <Text style={styles.body}>Remaining findings for these facilities · {event.details.remaining_findings}</Text>}
        {event.details.replacement_finding_id && <WorkspaceLink
          href={{ pathname: "/facility-quality/findings/[findingId]", params: { findingId: event.details.replacement_finding_id } }}
          label="Review remaining quality finding" />}
      </View>)}
      {offset > 0 && <Action secondary label="Newer events" onPress={() => setOffset(offset - 20)} />}
      {result.data.data.length === 20 && offset < 10000 && <Action secondary label="Older events" onPress={() => setOffset(offset + 20)} />}
    </>}
  </AppCard>;
}

export default function ReconciliationCaseScreen() {
  const { caseId } = useLocalSearchParams<{ caseId: string }>();
  const load = useCallback((signal: AbortSignal) => reconciliationCase(caseId, signal), [caseId]);
  const { result, retry } = useBackendRequest(load);
  const data = result.kind === "success" ? result.data : null;
  return <AppScreen admin title="Reconciliation case" description="Review source records, evidence, and correction progress.">
    <WorkspaceLink href="/facility-reconciliation" label="Back to reconciliation queue" />
    <Action secondary label="Refresh case" onPress={retry} />
    {result.kind === "loading" && <ActivityIndicator />}
    {result.kind === "error" && <Notice error text={result.message} />}
    {data && <>
      <AppCard title={`${data.case.priority} · ${data.case.status.replaceAll("_", " ")}`}>
        <Text style={styles.body}>Investigator · {data.case.assigned_to ?? "Unassigned"}</Text>
        <WorkspaceLink href={{ pathname: "/facility-quality/findings/[findingId]", params: { findingId: data.finding.id } }}
          label={`Source finding · ${data.finding.rule_code}`} />
        <View style={styles.row}>
          <FacilityComparison label="Facility" facility={data.facility} version={data.case.source_facility_version} />
          {data.candidate && <FacilityComparison label="Candidate" facility={data.candidate} version={data.case.source_candidate_version} />}
        </View>
        {data.candidate && data.candidate.management_version !== data.case.source_candidate_version &&
          <Notice text="Candidate changed after this case was opened. Review a fresh quality finding." />}
      </AppCard>
      {(data.evidence.length > 0 || data.proposals.length > 0) && <AppCard title="Evidence and proposal revisions">
        {data.evidence.map(entry => <View key={entry.id}>
          <Text style={styles.link}>{entry.reference} · {entry.evidence_type.replaceAll("_", " ")}</Text>
          <Text style={styles.body}>{entry.description}</Text>
          <Text selectable style={styles.body}>SHA-256 · {entry.content_sha256}</Text>
        </View>)}
        {data.proposals.map(proposal => <WorkspaceLink key={proposal.id}
          href={{ pathname: "/facility-reconciliation/proposals/[proposalId]", params: { proposalId: proposal.id } }}
          label={`Review proposal revision ${proposal.revision}`} />)}
      </AppCard>}
      {["open", "investigating", "needs_revision", "applied"].includes(data.case.status) &&
        <Investigation key={data.case.version} data={data} refresh={retry} />}
      <History caseId={caseId} />
      {data.case.status === "verified" && <WorkspaceLink href="/integration-acceptance" label="Review cross-workflow consistency" />}
    </>}
  </AppScreen>;
}
