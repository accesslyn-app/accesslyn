import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, Linking, Text } from "react-native";
import { Action, LoadingScreen, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, EmptyState, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { measurements } from "@/services/facilityService";
import { isFacilityId } from "@/services/mapService";
import { loadFacilityEvaluation, outcomeLabels } from "@/services/ontologyService";
import { reportFeatureLabel } from "@/services/reportService";

function valueLabel(value: number | boolean | null, unit: string | null) {
  if (value === null) return "Unknown";
  if (typeof value === "boolean") return value ? "Present" : "Absent";
  return `${value}${unit === "percent" ? "%" : unit ? ` ${unit}` : ""}`;
}

function EvaluationPage({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadFacilityEvaluation(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  const evaluation = result.kind === "success" ? result.data : null;
  return (
    <AppScreen admin title={evaluation?.facility_name ?? "Ontology evaluation"} description="Read-only evaluation of published accessibility observations.">
      <ResponsiveGrid><WorkspaceLink href="/ontology-evaluations" label="Choose another facility" /></ResponsiveGrid>
      <Notice text="Demonstration comparisons do not establish Armenian legal compliance or a facility accessibility rating." />
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading evaluation" />}
      {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry evaluation" onPress={retry} /></>}
      {evaluation && <>
        <Text style={styles.body}>Ontology {evaluation.ontology_version} · Rules {evaluation.catalog_version}</Text>
        {!evaluation.results.length && (
          <EmptyState title="No published accessibility observations" description="Evaluations will appear after reviewed fields are published for this facility." />
        )}
        {evaluation.results.map((item) => {
          const measure = item.property === "is_available" ? "Availability" : measurements[item.property as keyof typeof measurements]?.[0];
          const demo = item.rule_status === "demonstration_only" && (item.outcome === "pass" || item.outcome === "fail");
          return (
            <AppCard key={`${item.feature_type}:${item.rule_id}:${item.rule_version}`} title={reportFeatureLabel(item.feature_type)}>
              <Text style={styles.link}>{demo ? "Demo rule · " : ""}{outcomeLabels[item.outcome]}</Text>
              {measure && <Text style={styles.body}>{measure}: {valueLabel(item.input_value, item.unit)}</Text>}
              {item.threshold !== null && <Text style={styles.body}>
                Comparison threshold: {item.operator === "less_than_or_equal" ? "≤" : "≥"} {valueLabel(item.threshold, item.unit)}
              </Text>}
              <Text style={styles.body}>{item.explanation}</Text>
              {!!item.applicability && <Text style={styles.body}>{item.applicability}</Text>}
              {!!item.rule_id && <Text style={styles.body}>{item.rule_id} · Version {item.rule_version}</Text>}
              {item.source && <Text accessibilityRole="link" style={styles.link}
                onPress={() => { const url = item.source?.url; if (url) void Linking.openURL(url); }}>
                {item.source.title} · Section {item.source.section}
              </Text>}
            </AppCard>
          );
        })}
      </>}
    </AppScreen>
  );
}

export default function FacilityOntologyEvaluation() {
  const { loading } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (loading) return <LoadingScreen />;
  return isFacilityId(id) ? <EvaluationPage key={id} id={id.toLowerCase()} /> :
    <AppScreen admin title="Evaluation unavailable" description="This facility link is invalid." />;
}
