import { AppScreen, EmptyState } from "@/components/layout/AppScreen";
import { FutureControl } from "@/components/layout/WorkspaceLinks";

export default function ManageFacilities() {
  return (
    <AppScreen admin title="Manage Facilities" description="Maintain the medical facility directory and its accessibility information.">
      <EmptyState title="Facility management is coming later" description="Facility records and verification controls will appear here when the directory is connected.">
        <FutureControl label="Add a facility" />
      </EmptyState>
    </AppScreen>
  );
}
