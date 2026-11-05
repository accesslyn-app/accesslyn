import { Text, View } from "react-native";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";

export default function Dashboard() {
  return (
    <AppScreen admin title="Admin Overview" description="Keep accessibility information useful, reliable, and grounded in the community.">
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
