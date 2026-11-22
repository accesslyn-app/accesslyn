import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, TextInput } from "react-native";
import { Action, LoadingScreen, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { VerificationAssessment } from "@/components/reports/VerificationAssessment";
import { ReviewEvidence } from "@/components/reports/ReviewEvidence";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { ApiError } from "@/services/apiClient";
import { measurements } from "@/services/facilityService";
import { isFacilityId } from "@/services/mapService";
import { loadReviewDetail, submitDecision, type Decision } from "@/services/moderationService";
import { reportFeatureLabel, reportStatuses } from "@/services/reportService";

function Review({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadReviewDetail(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  const report = result.kind === "success" ? result.data : null;
  const [decision, setDecision] = useState<Decision>();
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const [busy, setBusy] = useState(false);
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);

  function confirm(value: Decision) {
    setMessage(undefined);
    if (!note.trim()) {
      setMessage({ text: "Enter a review note before choosing a decision.", error: true });
      return;
    }
    setDecision(value);
  }

  async function decide() {
    if (!decision || report?.status !== "pending" || attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    try {
      const saved = await submitDecision(id, decision, note.trim(), controller.signal);
      if (controller.signal.aborted) return;
      setDecision(undefined);
      setMessage({ text: `Decision saved: ${reportStatuses[saved.status]}.`, error: false });
      retry();
    } catch (error) {
      if (controller.signal.aborted) return;
      setDecision(undefined);
      if (error instanceof ApiError && error.problem === "conflict") {
        setMessage({ text: "This report has already been reviewed. The latest status is loading.", error: true });
        retry();
      } else {
        setMessage({ text: error instanceof Error ? error.message : "Could not save the decision.", error: true });
      }
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <AppScreen admin title="Report review" description="Review the private evidence and record a decision.">
      <ResponsiveGrid>
        <Action secondary label="Back to queue" onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/(admin)/review-reports");
        }} />
      </ResponsiveGrid>
      {message && <Notice text={message.text} error={message.error} />}
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading report" />}
      {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry report" onPress={retry} /></>}
      {report && <>
        <AppCard title={report.facility_name || "Facility unavailable"}>
          <Text style={styles.body}>{reportFeatureLabel(report.feature_type)} · {reportStatuses[report.status]}</Text>
          <Text style={styles.body}>Submitted {new Date(report.created_at).toLocaleString()}</Text>
          <Text style={styles.body}>Reported availability: {report.is_available === null ? "Unknown" : report.is_available ? "Present" : "Absent"}</Text>
          <Text style={styles.body}>{report.observation}</Text>
          {Object.entries(measurements).map(([key, [label, unit]]) => {
            const value = report.measurements[key];
            return typeof value === "number" ? <Text style={styles.body} key={key}>{label}: {value} {unit}</Text> : null;
          })}
          {!!report.facility_name && <WorkspaceLink href={{ pathname: "/facilities/[id]", params: { id: report.facility_id } }} label="Open facility" />}
        </AppCard>
        <ReviewEvidence id={id} />
        <VerificationAssessment reportId={id} />
        {report.status === "pending" ? (
          <AppCard title="Moderation decision">
            <Text style={styles.body}>A decision updates the report status. Facility accessibility data stays separate.</Text>
            <TextInput accessibilityLabel="Review note" placeholder="Explain your decision" multiline maxLength={1000}
              editable={!busy && !decision} value={note} onChangeText={setNote}
              style={[styles.control, styles.body, { minHeight: 95, paddingVertical: 12, textAlignVertical: "top" }]} />
            {decision ? <>
              <Text style={styles.body}>{decision === "approve" ? "Approve" : "Reject"} this report? This decision is final.</Text>
              <ResponsiveGrid>
                <Action label={decision === "approve" ? "Confirm approval" : "Confirm rejection"} busy={busy} onPress={() => void decide()} />
                {!busy && <Action secondary label="Cancel decision" onPress={() => setDecision(undefined)} />}
              </ResponsiveGrid>
            </> : <ResponsiveGrid>
              <Action label="Approve" onPress={() => confirm("approve")} />
              <Action secondary label="Reject" onPress={() => confirm("reject")} />
            </ResponsiveGrid>}
          </AppCard>
        ) : (
          <AppCard title="Review history">
            <Text style={styles.body}>Status: {reportStatuses[report.status]}</Text>
            {report.review && <>
              <Text style={styles.body}>Reviewed {new Date(report.review.reviewed_at).toLocaleString()}</Text>
              {!!report.review.review_note && <Text style={styles.body}>{report.review.review_note}</Text>}
            </>}
          </AppCard>
        )}
      </>}
    </AppScreen>
  );
}

export default function ReviewRoute() {
  const { loading } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (loading) return <LoadingScreen />;
  return isFacilityId(id) ? <Review key={id} id={id.toLowerCase()} /> :
    <AppScreen admin title="Report unavailable" description="This report link is invalid." />;
}
