import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { ReportPhotos } from "@/components/reports/ReportPhotos";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { loadAnalysisHistory, requestAnalysis, type AnalysisJob } from "@/services/aiAnalysisService";
import { ApiError } from "@/services/apiClient";
import { loadReviewPhotos } from "@/services/moderationService";
import { reportFeatureLabel } from "@/services/reportService";

const statuses = {
  queued: "Queued", processing: "Processing", completed: "Completed", failed: "Failed",
};
const presence = {
  present: "Visible in the photo", possibly_present: "Possibly visible",
  not_visible: "Not visible in this photo", uncertain: "Uncertain",
};
const limitations = {
  image_only: "The image alone cannot establish accessibility.",
  no_scale: "The image does not provide a reliable measurement scale.",
  limited_visibility: "The feature is only partly visible.",
};

function active(job: AnalysisJob) {
  return job.status === "queued" || job.status === "processing";
}

export function ReviewEvidence({ id }: { id: string }) {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => loadAnalysisHistory(id, offset, signal), [id, offset]);
  const { result, retry } = useBackendRequest(load);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);
  const page = result.kind === "success" ? result.data : undefined;
  const hasActive = page?.data.some(active);

  useEffect(() => {
    if (!hasActive) return;
    const timer = setTimeout(retry, 3000);
    return () => clearTimeout(timer);
  }, [hasActive, retry]);

  async function analyze(photoId: string) {
    if (attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    setMessage(undefined);
    try {
      await requestAnalysis(id, photoId, controller.signal);
      if (!controller.signal.aborted) setMessage({ text: "Photo analysis queued." });
    } catch (error) {
      if (!controller.signal.aborted) setMessage({
        text: error instanceof ApiError && error.problem === "conflict"
          ? "Analysis is already running for this photo."
          : "Could not request analysis. Try again.",
        error: true,
      });
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        if (offset) setOffset(0);
        else retry();
      }
    }
  }

  return (
    <ReportPhotos
      id={id}
      loadPhotos={loadReviewPhotos}
      renderPhotoAction={(photoId, index) =>
      page?.enabled && !page.data.some((job) => job.image_id === photoId && active(job))
        ? <Action secondary label={`Analyze photo ${index + 1}`} busy={busy}
            onPress={() => void analyze(photoId)} />
        : null}
      renderAfterPhotos={(photos) => (
        <AppCard title="AI evidence analysis">
          <Text style={styles.body}>Advisory only. Review the original photo before making a decision.</Text>
          {message && <Notice text={message.text} error={message.error} />}
          {result.kind === "loading" && <Text style={styles.body}>Loading analysis history…</Text>}
          {result.kind === "error" && <>
            <Notice error text="Analysis history is unavailable." />
            <Action secondary label="Retry analysis history" onPress={retry} />
          </>}
          {page && <>
            {!page.enabled && <Text style={styles.body}>New analysis is disabled on this server.</Text>}
            {!page.data.length && <Text style={styles.body}>No analyses on this page.</Text>}
            {page.data.map((job) => {
              const photoIndex = photos.findIndex((photo) => photo.id === job.image_id);
              return <View key={job.id}>
                {photoIndex >= 0 && <Text style={styles.body}>Report photo {photoIndex + 1}</Text>}
                <Text style={styles.body}>{statuses[job.status]} · {job.model_id} {job.model_version}</Text>
                <Text style={styles.body}>{new Date(job.completed_at ?? job.created_at).toLocaleString()} · {job.prompt_version}</Text>
                {job.model_id === "accesslyn-mock" && <Text style={styles.body}>Demonstration result from the local mock.</Text>}
                {job.status === "failed" && <Text style={styles.body}>Analysis failed. You can request a new analysis for the photo.</Text>}
                {job.status === "completed" && !job.findings.length && <Text style={styles.body}>No observations returned.</Text>}
                {job.findings.map((finding, index) => <View key={index}>
                  <Text style={styles.body}>{reportFeatureLabel(finding.feature_type)} · {presence[finding.visual_presence]}</Text>
                  {finding.confidence !== null && <Text style={styles.body}>Uncalibrated confidence: {Math.round(finding.confidence * 100)}%</Text>}
                  <Text style={styles.body}>{finding.limitations.map((code) => limitations[code]).join(" ")}</Text>
                </View>)}
              </View>;
            })}
            <ResponsiveGrid>
              {offset > 0 && <Action secondary label="Newer analyses" onPress={() => setOffset(offset - 20)} />}
              {page.data.length === 20 && <Action secondary label="Older analyses" onPress={() => setOffset(offset + 20)} />}
            </ResponsiveGrid>
          </>}
        </AppCard>
      )}
    />
  );
}
