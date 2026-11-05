import { Image } from "expo-image";
import { useCallback, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { useBackendRequest } from "@/hooks/useBackendRequest";

export function ReportPhotos({ id, loadPhotos }: {
  id: string;
  loadPhotos: (id: string, signal: AbortSignal) => Promise<{ id: string; url: string }[]>;
}) {
  const load = useCallback((signal: AbortSignal) => loadPhotos(id, signal), [id, loadPhotos]);
  const { result, retry } = useBackendRequest(load);
  const [failed, setFailed] = useState(false);
  return (
    <AppCard title="Private photos">
      {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading photos" />}
      {result.kind === "error" && <Notice error text={result.message} />}
      {failed && <Notice error text="A photo could not load. Refresh photos to try again." />}
      {result.kind === "success" && result.data.length === 0 && <Text style={styles.body}>No photos attached.</Text>}
      {result.kind === "success" && result.data.map((photo, index) => (
        <Image key={photo.id} source={photo.url} accessibilityLabel={`Report photo ${index + 1}`}
          cachePolicy="none" onError={() => setFailed(true)} contentFit="contain"
          style={{ width: "100%", maxWidth: 420, height: 240, borderRadius: 8 }} />
      ))}
      {(failed || result.kind === "error") && (
        <Action secondary label="Refresh photos" onPress={() => { setFailed(false); retry(); }} />
      )}
    </AppCard>
  );
}
