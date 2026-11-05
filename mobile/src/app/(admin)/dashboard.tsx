import { Text, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { getAdminStatus } from "@/services/backendService";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";

export default function Dashboard() {
  const status = useBackendRequest(getAdminStatus);
  return (
    <AppScreen admin title="Admin Overview" description="Keep accessibility information useful, reliable, and grounded in the community.">
      <AppCard title="Backend access">
        {status.result.kind === "loading" && (
          <Text accessibilityLiveRegion="polite" style={styles.body}>Checking administrator access…</Text>
        )}
        {status.result.kind === "success" && (
          <Text style={styles.body}>Administrator access confirmed by the API.</Text>
        )}
        {status.result.kind === "error" && (
          <>
            <Notice text={status.result.message} error />
            <Action label="Retry access check" secondary onPress={status.retry} />
          </>
        )}
      </AppCard>
      <AppCard title="Your review workspace">
        <Text style={styles.body}>Open the spaces for community reports and facility management.</Text>
        <View style={styles.row}>
          <WorkspaceLink href="/(admin)/review-reports" label="Review reports" />
          <WorkspaceLink href="/(admin)/manage-facilities" label="Manage facilities" />
        </View>
      </AppCard>
    </AppScreen>
  );
}
