import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput } from "react-native";
import { Action, LoadingScreen, Notice } from "@/components/auth/AuthUI";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { PublicationValues } from "@/components/publication/PublicationValues";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { ApiError } from "@/services/apiClient";
import { featureLabels, measurements } from "@/services/facilityService";
import { isFacilityId } from "@/services/mapService";
import { decidePublication, loadPublicationPreview, type MeasurementKey, type Preview, type PublishOptions } from "@/services/publicationService";
import { reportFeatureLabel } from "@/services/reportService";

function Decision({ preview, reload }: { preview: Preview; reload: (message: string) => void }) {
  const [fields, setFields] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<"publish" | "dismiss">();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);
  const includeAvailability = fields.includes("is_available");
  const allowed = Object.hasOwn(featureLabels, preview.feature_type);
  const canPublish = allowed && fields.length > 0 && (preview.has_feature || includeAvailability);
  const options = [
    ...(preview.proposed.is_available === null ? [] : [{ key: "is_available", label: "Availability" }]),
    ...Object.keys(preview.proposed.measurements).map((key) => ({ key, label: measurements[key as MeasurementKey][0] })),
  ];

  function confirm(action: "publish" | "dismiss") {
    if (!reason.trim()) { setMessage("Enter a reason first."); return; }
    if (action === "publish" && !canPublish) {
      setMessage("Select fields to publish. A new feature needs an availability observation.");
      return;
    }
    setMessage("");
    setDecision(action);
  }

  async function submit() {
    if (!decision || attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    const payload: PublishOptions | null = decision === "publish" ? {
      expected_version: preview.version, include_availability: includeAvailability,
      measurement_keys: fields.filter((key) => key !== "is_available") as MeasurementKey[],
    } : null;
    try {
      const result = await decidePublication(preview.report_id, reason.trim(), payload, controller.signal);
      if (!controller.signal.aborted) reload(result.publication_status === "published" ? "Selected fields published." : "Candidate dismissed.");
    } catch (error) {
      if (controller.signal.aborted) return;
      setDecision(undefined);
      if (error instanceof ApiError && error.problem === "conflict") {
        reload("This candidate or its facility values changed. Review the refreshed preview.");
      } else setMessage(error instanceof Error ? error.message : "Could not save the decision.");
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <AppCard title="Publication decision">
      <Text style={styles.body}>Select only the fields you want to publish.</Text>
      {options.map(({ key, label }) => (
        <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{ checked: fields.includes(key), disabled: !!decision }}
          disabled={!!decision} style={styles.control}
          onPress={() => setFields((values) => values.includes(key) ? values.filter((value) => value !== key) : [...values, key])}>
          <Text style={styles.link}>{fields.includes(key) ? "☑" : "☐"} {label}</Text>
        </Pressable>
      ))}
      <TextInput accessibilityLabel="Publication reason" placeholder="Explain your decision" value={reason} onChangeText={setReason}
        editable={!decision} multiline maxLength={1000} style={[styles.control, styles.body, { minHeight: 90 }]} />
      {!!message && <Notice error text={message} />}
      {decision ? <>
        <Text style={styles.body}>{decision === "publish" ? "Publish the selected fields to the facility page?" : "Dismiss this candidate from publication?"}</Text>
        <ResponsiveGrid>
          <Action label={decision === "publish" ? "Confirm publication" : "Confirm dismissal"} busy={busy} onPress={() => void submit()} />
          {!busy && <Action secondary label="Cancel" onPress={() => setDecision(undefined)} />}
        </ResponsiveGrid>
      </> : <ResponsiveGrid>
        <Action label="Publish selected fields" onPress={() => confirm("publish")} />
        <Action secondary label="Dismiss candidate" onPress={() => confirm("dismiss")} />
      </ResponsiveGrid>}
    </AppCard>
  );
}

function PreviewPage({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => loadPublicationPreview(id, signal), [id]);
  const { result, retry } = useBackendRequest(load);
  const [message, setMessage] = useState("");
  const preview = result.kind === "success" ? result.data : null;
  return (
    <AppScreen admin title="Publication preview" description="Compare the current facility information with the verified report.">
      <ResponsiveGrid><WorkspaceLink href="/publication-queue" label="Back to publication queue" /></ResponsiveGrid>
      {!!message && <Notice text={message} />}
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading publication preview" />}
      {result.kind === "error" && <><Notice error text={result.message} /><Action secondary label="Retry preview" onPress={retry} /></>}
      {preview && <>
        <AppCard title={preview.facility_name}><Text style={styles.body}>{reportFeatureLabel(preview.feature_type)}</Text></AppCard>
        <PublicationValues title="Current facility values" values={preview.current} />
        <PublicationValues title="Proposed report values" values={preview.proposed} />
        {preview.publication_status === "unpublished"
          ? <Decision key={preview.version} preview={preview} reload={(notice) => { setMessage(notice); retry(); }} />
          : <Notice text={preview.publication_status === "published" ? "This report has been published." : "This report was dismissed from publication."} />}
      </>}
    </AppScreen>
  );
}

export default function PublicationPreview() {
  const { loading } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (loading) return <LoadingScreen />;
  return isFacilityId(id) ? <PreviewPage key={id} id={id.toLowerCase()} /> :
    <AppScreen admin title="Publication unavailable" description="This report link is invalid." />;
}
