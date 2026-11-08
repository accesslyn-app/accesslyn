import { useCallback, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { Action, Field, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { QualitySummary, useReviewAction } from "@/components/scoring/ReviewUI";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { createReview, reviewBatches } from "@/services/scoringReviewService";

export default function Reviews() {
  const [offset, setOffset] = useState(0);
  const [title, setTitle] = useState(""); const [previous, setPrevious] = useState(""); const [seed, setSeed] = useState("day20-review");
  const load = useCallback((signal: AbortSignal) => reviewBatches(offset, signal), [offset]);
  const { result, retry } = useBackendRequest(load); const action = useReviewAction(retry);
  return <AppScreen admin title="Scoring quality reviews" description="Review demonstration scores. Feedback never changes public data or certifies accessibility.">
    <WorkspaceLink href="/(admin)/dashboard" label="Admin Overview" />
    <WorkspaceLink href="/accessibility-scoring" label="Save or inspect scoring snapshots" />
    {action.notice}
    <AppCard title="Create review batch">
      <Field label="Batch title" value={title} onChangeText={setTitle} maxLength={200} />
      <Field label="Selection seed" value={seed} onChangeText={setSeed} maxLength={100} />
      <Field label="Earlier closed batch UUID (optional)" value={previous} onChangeText={setPrevious} autoCapitalize="none" />
      <Text style={styles.body}>Selects up to 12 existing snapshots. Missing strata are recorded as unavailable. Save a score snapshot first if none exist.</Text>
      {title.trim() && seed.trim() ? <Action label="Create batch" busy={action.busy} onPress={() => void action.run(signal => previous.trim() ? createReview(title, seed, signal, previous.trim()) : createReview(title, seed, signal))} /> : null}
    </AppCard>
    {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading review batches" />}
    {result.kind === "error" && <Notice error text={result.message} />}
    <Action secondary label="Refresh review batches" onPress={retry} />
    {result.kind === "success" && <>
      {!result.data.length && <Text style={styles.body}>No review batches on this page.</Text>}
      {result.data.map(({batch, summary}) => <AppCard key={batch.id} title={`${batch.title} · ${batch.status}`}>
        <Text style={styles.body}>Protocol {batch.protocol_version} · Model {batch.scoring_model_version}</Text>
        <QualitySummary summary={summary} />
        <WorkspaceLink href={{pathname:"/scoring-reviews/[id]",params:{id:batch.id}}} label={`Open ${batch.title}`} />
      </AppCard>)}
      {offset > 0 && <Action secondary label="Newer batches" onPress={() => setOffset(offset - 20)} />}
      {result.data.length === 20 && offset < 10000 && <Action secondary label="Older batches" onPress={() => setOffset(offset + 20)} />}
    </>}
  </AppScreen>;
}
