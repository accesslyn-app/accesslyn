import { AppScreen, EmptyState } from "@/components/layout/AppScreen";
import { FutureControl } from "@/components/layout/WorkspaceLinks";

export default function Map() {
  return (
    <AppScreen title="Map" description="Plan a visit to a medical facility in Yerevan.">
      <FutureControl label="Search by location" />
      <EmptyState title="The map is coming later" description="This is where you’ll see medical facilities and the accessibility information available for each location." />
    </AppScreen>
  );
}
