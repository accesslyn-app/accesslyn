import { View } from "react-native";
import { AppScreen, EmptyState, appScreenStyles } from "@/components/layout/AppScreen";
import { FutureControl } from "@/components/layout/WorkspaceLinks";

export default function Facilities() {
  return (
    <AppScreen title="Facilities" description="Find information about medical facilities and their accessibility features.">
      <View style={appScreenStyles.row}>
        <FutureControl label="Search facilities" />
        <FutureControl label="Filter facilities" />
      </View>
      <EmptyState title="Facility listings are coming later" description="Facility names, addresses, and accessibility details will appear here when the directory is connected." />
    </AppScreen>
  );
}
