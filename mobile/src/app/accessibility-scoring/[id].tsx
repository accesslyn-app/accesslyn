import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Text, View } from "react-native";
import { Action, LoadingScreen, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { ApiError } from "@/services/apiClient";
import { featureLabels } from "@/services/facilityService";
import { isFacilityId } from "@/services/mapService";
import {
  componentOutcomes, loadScore, loadScoreDetail, saveScore, scoreStatuses, type ScoreResult, type ScoreExplanation,
} from "@/services/scoringService";

export function ExplanationPanel({ explanation }: { explanation?: ScoreExplanation }) {
  if (!explanation) return null;
  return <AppCard title="Why this score?">
    <Text style={styles.body}>{explanation.summary}</Text>
    {explanation.coverage_threshold !== null && <Text style={styles.body}>
      Minimum modeled coverage: {explanation.coverage_threshold}%
    </Text>}
    {explanation.categories.map((category) => <View key={category.category}>
      <Text style={styles.link}>{category.label} · {category.included_in_score ? "Included in calculation" : "Excluded from calculation"}</Text>
      <Text style={styles.body}>{category.message}</Text>
      <Text style={styles.body}>Applicability: {category.applicability === "published_present" ? "Published presence" : "Unresolved"} · Weight: {category.weight}</Text>
      <Text style={styles.body}>Passing contribution: {category.numerator_contribution === null ? "Unknown" : category.numerator_contribution} · Evaluated coverage: {category.included_in_evaluated_coverage ? "Included" : "Excluded"}</Text>
      <Text style={styles.body}>Coverage denominator: {category.included_in_coverage_denominator ? "Included" : "Excluded"}</Text>
      <Text style={styles.body}>Reason: {category.reason_code}</Text>
      {category.rules.length > 0 && <Text style={styles.body}>Rules: {category.rules.join(", ")}</Text>}
      {category.publications.map((source) => <Text key={source.id} style={styles.body}>
        Publication {source.id} · {new Date(source.published_at).toLocaleString()}
      </Text>)}
    </View>)}
    <Text style={styles.body}>Demonstration model only. Unknown evidence is excluded from evaluation and remains in the modeled coverage denominator.</Text>
  </AppCard>;
}

export function ScoreBreakdown({ result }: { result: ScoreResult }) {
  return <>
    <Notice text={result.disclaimer} />
    <Text style={styles.link}>{scoreStatuses[result.status]}</Text>
    <ExplanationPanel explanation={result.explanation} />
    <Text style={styles.body}>Score: {result.score === null ? "Unavailable" : `${result.score} / 100`}</Text>
    <Text style={styles.body}>Modeled data coverage: {result.coverage}% · {result.evaluated_weight} of {result.modeled_weight} weighted categories evaluated</Text>
    {!result.applicability_complete && <Text style={styles.body}>Applicability is incomplete. More reviewed context is required.</Text>}
    <Text style={styles.body}>Model {result.scoring_model_version} · Ontology {result.ontology_version} · Catalog {result.catalog_version}</Text>
    {result.components.map((component) => <AppCard key={component.feature_type} title={featureLabels[component.feature_type]}>
      <Text style={styles.link}>{componentOutcomes[component.outcome]}</Text>
      <Text style={styles.body}>Prototype weight: {component.weight} · Contribution: {component.contribution === null ? "Unknown" : component.weight * component.contribution}</Text>
      <Text style={styles.body}>{component.explanation}</Text>
      {component.evaluations.map((rule) => <View key={rule.rule_id}>
        <Text style={styles.body}>{rule.rule_id} · Version {rule.rule_version} · {rule.outcome}</Text>
        {rule.input_value !== null && <Text style={styles.body}>Published input: {String(rule.input_value)} {rule.unit}</Text>}
        <Text style={styles.body}>{rule.explanation}</Text>
        {rule.source && <Text accessibilityRole="link" style={styles.link} onPress={() => {
          if (rule.source) void Linking.openURL(rule.source.url);
        }}>{rule.source.title} · Section {rule.source.section}</Text>}
      </View>)}
    </AppCard>)}
    {result.outside_model.length > 0 && <Text style={styles.body}>
      Published categories outside this model: {result.outside_model.map((type) => featureLabels[type]).join(", ")}
    </Text>}
  </>;
}

function Snapshot({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadScoreDetail(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  return <AppCard title="Saved scoring snapshot">
    {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading saved score" />}
    {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry saved score" onPress={retry} /></>}
    {result.kind === "success" && <>
      <Text style={styles.body}>Saved {new Date(result.data.calculated_at).toLocaleString()}</Text>
      {result.data.stale && <Notice text="Stale snapshot. Published evidence or scoring configuration has changed." />}
      <ScoreBreakdown result={{ ...result.data.result, explanation: result.data.explanation }} />
      {result.data.input_snapshot.features.map((feature) => <View key={feature.id}>
        <Text style={styles.body}>{featureLabels[feature.feature_type]} · Published {new Date(feature.published_at).toLocaleString()}</Text>
        {feature.publications.map((publication) => <Text style={styles.body} key={publication.id}>
          Publication {publication.id} · {new Date(publication.published_at).toLocaleString()}
        </Text>)}
      </View>)}
    </>}
  </AppCard>;
}

function ScoringPage({ id }: { id: string }) {
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const attempt = useRef<AbortController | null>(null);
  const load = useCallback((signal: AbortSignal) => loadScore(id, offset, signal), [id, offset]);
  const { result, retry } = useBackendRequest(load);
  useEffect(() => () => attempt.current?.abort(), []);

  async function persist() {
    if (result.kind !== "success" || attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    setNotice(undefined);
    try {
      const saved = await saveScore(id, result.data.preview, controller.signal);
      if (controller.signal.aborted) return;
      setSelected(saved.score_id);
      setRevision((value) => value + 1);
      setNotice({ text: saved.reused ? "Unchanged evidence. Existing snapshot opened." : "Scoring snapshot saved." });
      if (offset) setOffset(0);
      else retry();
    } catch (error) {
      if (controller.signal.aborted) return;
      setNotice({
        error: true,
        text: error instanceof ApiError && error.problem === "conflict"
          ? "Published evidence changed. Review the refreshed preview before saving."
          : "Could not save the snapshot. Check the server configuration and try again.",
      });
      retry();
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <AppScreen admin title="Internal accessibility scoring" description="Inspect published ramp and entrance measurements using a demonstration model.">
    <WorkspaceLink href="/accessibility-scoring" label="Choose another facility" />
    <WorkspaceLink href={{ pathname: "/facilities/[id]", params: { id } }} label="Open facility" />
    {notice && <Notice text={notice.text} error={notice.error} />}
    {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading scoring preview" />}
    {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry scoring preview" onPress={retry} /></>}
    {result.kind === "success" && <>
      <AppCard title="Current preview">
        <ScoreBreakdown result={result.data.preview} />
        {result.data.preview.can_save
          ? <Action label="Save internal snapshot" busy={busy} onPress={() => void persist()} />
          : <Text style={styles.body}>Saving requires server configuration.</Text>}
        <Action secondary label="Refresh scoring preview" onPress={() => { retry(); setRevision((value) => value + 1); }} />
      </AppCard>
      <AppCard title="Score history">
        {!result.data.history.length && <Text style={styles.body}>No saved scores on this page.</Text>}
        {result.data.history.map((record) => <Action secondary key={record.id}
          label={`${new Date(record.calculated_at).toLocaleString()} · ${scoreStatuses[record.result.status]}${record.stale ? " · Stale" : ""}`}
          onPress={() => { setSelected(record.id); setRevision((value) => value + 1); }} />)}
        <ResponsiveGrid>
          {offset > 0 && <Action secondary label="Newer scores" onPress={() => setOffset(offset - 20)} />}
          {result.data.history.length === 20 && offset < 10000 && <Action secondary label="Older scores" onPress={() => setOffset(offset + 20)} />}
        </ResponsiveGrid>
      </AppCard>
    </>}
    {selected && <Snapshot id={selected} key={`${selected}-${revision}`} />}
  </AppScreen>;
}

export default function FacilityScoring() {
  const { loading } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (loading) return <LoadingScreen />;
  return isFacilityId(id) ? <ScoringPage id={id.toLowerCase()} key={id} /> :
    <AppScreen admin title="Scoring unavailable" description="This facility link is invalid." />;
}
