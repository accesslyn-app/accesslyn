import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { ApiError } from "@/services/apiClient";
import type { ReviewSummary } from "@/services/scoringReviewService";

export function useReviewAction(refresh: () => void, conflictMessage = "Review state or revision changed. Refresh, inspect the latest feedback, then try again.") {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function run(operation: (signal: AbortSignal) => Promise<unknown>, successText = "Review action saved.") {
    if (pending.current) return;
    const controller = new AbortController(); pending.current = controller; setBusy(true); setMessage(undefined);
    try {
      await operation(controller.signal);
      if (!controller.signal.aborted) { setMessage({ text: successText }); refresh(); }
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage({ error: true, text: error instanceof ApiError && error.problem === "conflict"
          ? conflictMessage
          : error instanceof Error ? error.message : "Review action failed. Try again." });
      }
    } finally { pending.current = null; if (!controller.signal.aborted) setBusy(false); }
  }
  return { busy, run, notice: message && <Notice text={message.text} error={message.error} /> };
}
export function QualitySummary({ summary }: { summary: ReviewSummary }) {
  const percent = (value: number | null) => value === null ? "Unavailable" : `${value}%`;
  return <AppCard title="Review quality metrics">
    <Text style={styles.body}>Reviewed {summary.reviewed} / {summary.assigned} assigned · Completion: {percent(summary.completion_rate)}</Text>
    <Text style={styles.body}>Decisive correctness judgments marked correct: {percent(summary.correctness_agreement)}</Text>
    <Text style={styles.body}>Uncertain correctness: {summary.uncertain} · Uncertain coverage: {summary.coverage_uncertain}</Text>
    <Text style={styles.body}>Explanation issue rate: {percent(summary.explanation_issue_rate)} · Coverage issue rate: {percent(summary.coverage_issue_rate)}</Text>
    <Text style={styles.body}>Blocking reviews: {summary.blocking}. These metrics describe reviewer judgments, not facility accessibility.</Text>
  </AppCard>;
}
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly T[]; onChange: (value: T) => void }) {
  return <View><Text style={styles.link}>{label}</Text><ResponsiveGrid minItemWidth={120} maxColumns={3}>{options.map(option =>
    <Action key={option} secondary compact selected={value === option} label={`${label}: ${option}${value === option ? " ✓" : ""}`} onPress={() => onChange(option)} />)}</ResponsiveGrid></View>;
}
