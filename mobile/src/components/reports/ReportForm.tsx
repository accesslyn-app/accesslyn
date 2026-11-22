import { ResponsiveGrid } from "@/components/layout/ResponsiveGrid";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { palette } from "@/constants/accesslyn";
import { ApiError } from "@/services/apiClient";
import { featureLabels, measurements, type FeatureType } from "@/services/facilityService";
import { createReport, maxPhotoBytes, measurementFields, uploadPhoto, type ReportInput } from "@/services/reportService";

const availabilityOptions = [
  { label: "Present", value: true }, { label: "Absent", value: false }, { label: "Unknown", value: null },
];

export function ReportForm({ id }: { id: string }) {
  const [feature, setFeature] = useState<FeatureType>("wheelchair_ramp");
  const [availability, setAvailability] = useState<boolean | null>(null);
  const [observation, setObservation] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<string>();
  const attempt = useRef<AbortController | null>(null);
  const [submission, setSubmission] = useState<ReportInput>();
  const picking = useRef(false);
  const uploaded = useRef(new Set<number>());
  useEffect(() => () => attempt.current?.abort(), []);
  const locked = busy || !!submission;

  async function pickPhotos() {
    if (locked || picking.current || photos.length >= 3) return;
    picking.current = true;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: 3 - photos.length,
      });
      if (result.canceled) return;
      if (result.assets.some((asset) => (asset.fileSize ?? asset.file?.size ?? 0) > maxPhotoBytes)) {
        setError("Choose photos of 4 MB or less.");
        return;
      }
      setError("");
      setPhotos((current) => [...current, ...result.assets].slice(0, 3));
    } catch {
      setError("Could not open your photo library.");
    } finally {
      picking.current = false;
    }
  }

  function openReport(reportId: string) {
    router.replace({ pathname: "/reports/[id]", params: { id: reportId, submitted: "1" } });
  }

  async function submit() {
    if (attempt.current || picking.current) return;
    let payload = submission;
    if (!payload) {
      const text = observation.trim();
      if (!text) {
        setError("Describe the accessibility feature or obstacle.");
        return;
      }
      const numeric: Record<string, number> = {};
      for (const key of measurementFields[feature]) {
        const raw = values[key]?.trim();
        if (!raw) continue;
        const value = Number(raw.replace(",", "."));
        if (!/^\d+(?:[.,]\d+)?$/.test(raw) || value <= 0 || value > (key === "slope_percent" ? 100 : 10000)) {
          setError(`Enter a valid ${measurements[key][0].toLowerCase()} measurement.`);
          return;
        }
        numeric[key] = value;
      }
      payload = { request_id: randomUUID(), feature_type: feature, observation: text, is_available: availability, measurements: numeric };
      setSubmission(payload);
    }
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    setError("");
    let reportId = saved;
    try {
      if (!reportId) {
        const report = await createReport(id, payload, controller.signal);
        reportId = report.id;
        setSaved(reportId);
      }
      for (const [index, photo] of photos.entries()) {
        if (uploaded.current.has(index)) continue;
        await uploadPhoto(reportId, index + 1, photo, controller.signal);
        uploaded.current.add(index);
      }
      if (!controller.signal.aborted) openReport(reportId);
    } catch (error) {
      if (!controller.signal.aborted) {
        if (!reportId && error instanceof ApiError && error.problem === "invalid") setSubmission(undefined);
        let message = error instanceof Error ? error.message : "Try again.";
        if (error instanceof ApiError && error.problem === "conflict") {
          message = reportId ? "This photo slot is already in use." : "This submission is already in use.";
        } else if (!reportId && error instanceof ApiError && error.problem === "invalid") {
          message = "Check the observation and measurements.";
        }
        setError(reportId ? `Report saved. Photo upload did not finish. ${message}` : message);
      }
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <>
      <AppCard title="Your observation">
        <Text style={styles.body}>Choose a feature</Text>
        <ResponsiveGrid minItemWidth={120} maxColumns={3}>
          {(Object.keys(featureLabels) as FeatureType[]).map((type) => (
            <Pressable key={type} accessibilityRole="button" accessibilityState={{ selected: feature === type, disabled: locked }}
              disabled={locked} style={[styles.control, { minHeight: 52, paddingVertical: 12, alignItems: "center", flexGrow: 1 }, feature === type && { backgroundColor: palette.mint }]}
              onPress={() => { setFeature(type); setValues({}); }}>
              <Text style={styles.link}>{featureLabels[type]}</Text>
            </Pressable>
          ))}
        </ResponsiveGrid>
        <Text style={styles.body}>Did you observe this feature?</Text>
        <ResponsiveGrid minItemWidth={120} maxColumns={3}>
          {availabilityOptions.map(({ label, value }) => (
            <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: availability === value, disabled: locked }}
              disabled={locked} style={[styles.control, { minHeight: 52, paddingVertical: 12, alignItems: "center", flexGrow: 1 }, availability === value && { backgroundColor: palette.mint }]}
              onPress={() => setAvailability(value)}>
              <Text style={styles.link}>{label}</Text>
            </Pressable>
          ))}
        </ResponsiveGrid>
        <Text style={styles.body}>Describe what you observed</Text>
        <TextInput accessibilityLabel="Observation" editable={!locked} multiline maxLength={2000} value={observation} onChangeText={setObservation}
          placeholder="Describe the feature or obstacle" placeholderTextColor={palette.muted}
          style={[styles.control, styles.body, { minHeight: 100, paddingVertical: 12, textAlignVertical: "top" }]} />
      </AppCard>
      <AppCard title="Measurements (optional)">
        {measurementFields[feature].map((key) => {
          const label = `${measurements[key][0]} (${measurements[key][1]})`;
          return <View key={key}>
            <Text style={styles.body}>{label}</Text>
            <TextInput accessibilityLabel={label} editable={!locked} inputMode="decimal" maxLength={12}
              value={values[key] ?? ""} onChangeText={(value) => setValues((current) => ({ ...current, [key]: value }))}
              style={[styles.control, styles.body]} />
          </View>;
        })}
      </AppCard>
      <AppCard title="Private photos (optional)">
        <Text style={styles.body}>Attach up to 3 JPEG, PNG, or WebP photos, each 4 MB or smaller.</Text>
        {!locked && photos.length < 3 && <Action secondary label="Choose photos" onPress={() => void pickPhotos()} />}
        {photos.map((photo, index) => <View key={index} style={styles.row}>
          <Image source={photo.uri} accessibilityLabel={`Selected photo ${index + 1}`} style={{ width: 110, height: 84, borderRadius: 8 }} />
          {!locked && <Action secondary label={`Remove photo ${index + 1}`} onPress={() => setPhotos((current) => current.filter((_, item) => item !== index))} />}
        </View>)}
      </AppCard>
      {saved && <Notice text="Your report was saved. It is pending review." />}
      {!!error && <Notice error text={error} />}
      <Action label={saved ? "Retry photo upload" : "Submit report"} busy={busy} onPress={() => void submit()} />
      {saved && !busy && <Action secondary label="View saved report" onPress={() => openReport(saved)} />}
    </>
  );
}
