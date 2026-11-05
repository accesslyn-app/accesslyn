import { Text, View } from "react-native";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { useAuth } from "@/contexts/AuthContext";

export default function Home() {
  const { profile } = useAuth();
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];

  return (
    <AppScreen
      title={firstName ? `Hello, ${firstName}.` : "Welcome to Accesslyn"}
      description="You’re part of a community making medical care in Yerevan easier to reach."
    >
      <AppCard title="Discover accessible care">
        <Text style={styles.body}>Explore Yerevan on the map or visit the facilities directory preview.</Text>
        <View style={styles.row}>
          <WorkspaceLink href="/(user)/map" label="Open map" />
          <WorkspaceLink href="/(user)/facilities" label="Browse facilities" />
        </View>
      </AppCard>
      <AppCard title="Contribute to the community">
        <Text style={styles.body}>Share an accessibility observation from a facility page and track its review status in My Reports.</Text>
        <View style={styles.row}>
          <WorkspaceLink href="/(user)/reports" label="Go to My Reports" />
        </View>
      </AppCard>
    </AppScreen>
  );
}
