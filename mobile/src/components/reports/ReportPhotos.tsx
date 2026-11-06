import { Image } from "expo-image";
import { Fragment, useCallback, useState, type ReactNode } from "react";
import { ActivityIndicator, Text } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { AppCard, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { useBackendRequest } from "@/hooks/useBackendRequest";

export function ReportPhotos({ id, loadPhotos, renderPhotoAction, renderAfterPhotos }: {
  id: string;
  renderPhotoAction?: (photoId: string, index: number) => ReactNode;
  renderAfterPhotos?: (photos: { id: string; url: string }[]) => ReactNode;
  loadPhotos: (id: string, signal: AbortSignal) => Promise<{ id: string; url: string }[]>;
}) {
  const load = useCallback((signal: AbortSignal) => loadPhotos(id, signal), [id, loadPhotos]);
  const { result, retry } = useBackendRequest(load);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <AppCard title="Private photos">
        {result.kind === "loading" && <ActivityIndicator accessibilityLabel="Loading photos" />}
        {result.kind === "error" && <Notice error text={result.message} />}
        {failed && <Notice error text="A photo could not load. Refresh photos to try again." />}
        {result.kind === "success" && result.data.length === 0 && <Text style={styles.body}>No photos attached.</Text>}
        {result.kind === "success" && result.data.map((photo, index) => (
          <Fragment key={photo.id}>
            <Image source={photo.url} accessibilityLabel={`Report photo ${index + 1}`}
              cachePolicy="none" onError={() => setFailed(true)} contentFit="contain"
              style={{ width: "100%", maxWidth: 420, height: 240, borderRadius: 8 }} />
            {renderPhotoAction?.(photo.id, index)}
          </Fragment>
        ))}
        {(failed || result.kind === "error") && (
          <Action secondary label="Refresh photos" onPress={() => { setFailed(false); retry(); }} />
        )}
      </AppCard>
      {renderAfterPhotos?.(result.kind === "success" ? result.data : [])}
    </>
  );
}
