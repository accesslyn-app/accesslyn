import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { Action, Field, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { QualitySummary, useReviewAction } from "@/components/scoring/ReviewUI";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { isFacilityId } from "@/services/mapService";
import { assignReviewer, batchTransition, reviewBatch, reviewEvidence, type ReviewItem } from "@/services/scoringReviewService";

function Assignment({ item, refresh }: { item: ReviewItem; refresh: () => void }) {
  const { profile } = useAuth(); const [reviewer, setReviewer] = useState(item.assigned_reviewer_id ?? "");
  const action = useReviewAction(refresh);
  return <>
    {action.notice}<Field label={`Reviewer UUID for ${item.id}`} value={reviewer} onChangeText={setReviewer} autoCapitalize="none" />
    {isFacilityId(reviewer) && <Action secondary label="Assign reviewer" busy={action.busy} onPress={() => void action.run(signal => assignReviewer(item.id, reviewer, signal))} />}
    {profile && <Action secondary label="Assign to me" busy={action.busy} onPress={() => void action.run(signal => assignReviewer(item.id, profile.id, signal))} />}
  </>;
}
function Evidence({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => reviewEvidence(id, signal), [id]); const {result, retry} = useBackendRequest(load);
  return <AppCard title="Frozen validation evidence">
    {result.kind === "loading" && <ActivityIndicator />}
    {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry evidence" onPress={retry}/></>}
    {result.kind === "success" && <>
      <Text selectable style={styles.body}>SHA-256: {result.data.manifest_sha256}</Text>
      <Text style={styles.body}>Finalized {result.data.finalized_at} by {result.data.finalized_by} · {result.data.evidence_version}</Text>
      <Text style={styles.body}>Selected snapshots: {result.data.manifest.items.length}</Text>
      <QualitySummary summary={result.data.manifest.metrics}/>
      {result.data.manifest.limitations.map(text => <Text style={styles.body} key={text}>{text}</Text>)}
      <Text selectable style={styles.body}>Canonical evidence: {result.data.canonical_manifest}</Text>
    </>}
  </AppCard>;
}
function BatchPage({id}: {id:string}) {
  const {profile} = useAuth(); const [confirm, setConfirm] = useState<"finalize" | "cancel">();
  const load = useCallback((signal: AbortSignal) => reviewBatch(id, signal), [id]); const { result, retry } = useBackendRequest(load);
  const action = useReviewAction(retry);
  return <AppScreen admin title="Scoring review batch" description="Frozen review evidence is not a public-use approval or legal certification.">
    <WorkspaceLink href="/scoring-reviews" label="All review batches" />{action.notice}
    <Action secondary label="Refresh batch" onPress={retry}/>
    {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading review batch" />}
    {result.kind === "error" && <Notice error text={result.message}/>}
    {result.kind === "success" && <>
      <Text style={styles.link}>{result.data.batch.title} · {result.data.batch.status}</Text>
      <Text style={styles.body}>{result.data.batch.protocol_version} · {result.data.batch.scoring_model_version} · Seed {result.data.batch.selection_seed}</Text>
      <QualitySummary summary={result.data.summary}/>
      <AppCard title="Sample coverage">
        {Object.entries(result.data.batch.selection_manifest.strata).map(([code,state]) => <Text key={code} style={styles.body}>{code}: {state}</Text>)}
      </AppCard>
      {result.data.items.map(item => <AppCard key={item.id} title={`Snapshot ${item.score_snapshot_id}`}>
        <Text style={styles.body}>{item.source_kind} · {item.stratum_codes.join(", ")} · Reviewer {item.assigned_reviewer_id ?? "Unassigned"}</Text>
        {result.data.batch.status === "draft" && profile?.id === result.data.batch.created_by && <Assignment item={item} refresh={retry} />}
        <WorkspaceLink href={{pathname:"/scoring-reviews/items/[id]",params:{id:item.id}}} label="Inspect review item"/>
      </AppCard>)}
      {profile?.id === result.data.batch.created_by && <>
        {result.data.batch.status === "draft" && result.data.summary.assigned === result.data.summary.total && <Action label="Start review" busy={action.busy} onPress={() => void action.run(signal => batchTransition(id,"start",signal))}/>}
        {result.data.batch.status === "in_review" && result.data.summary.can_finalize && <Action label="Finalize validation evidence" onPress={() => setConfirm("finalize")} />}
        {["draft","in_review"].includes(result.data.batch.status) && <Action secondary label="Cancel review batch" onPress={() => setConfirm("cancel")} />}
        {confirm && <AppCard title={confirm === "finalize" ? "Freeze latest feedback and evidence?" : "Cancel this review batch?"}>
          <Notice text="This closes the batch to further changes. No scores or public data will change." />
          <Action label={`Confirm ${confirm}`} busy={action.busy} onPress={() => void action.run(async signal => { await batchTransition(id,confirm,signal); setConfirm(undefined); })}/>
          <Action secondary label="Keep reviewing" onPress={() => setConfirm(undefined)}/>
        </AppCard>}
      </>}
      {result.data.batch.status === "finalized" && <Evidence id={id}/>}
    </>}
  </AppScreen>;
}
export default function ReviewBatchPage() {
  const {id}=useLocalSearchParams<{id:string}>();return isFacilityId(id) ? <BatchPage id={id} key={id}/> : <AppScreen admin title="Invalid review link" description="Choose a review batch."/>;
}
