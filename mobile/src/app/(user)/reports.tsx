import { AppScreen, EmptyState } from "@/components/layout/AppScreen";
import { FutureControl } from "@/components/layout/WorkspaceLinks";

export default function Reports() {
  return (
    <AppScreen title="My Reports" description="Track the accessibility observations you share with Accesslyn.">
      <EmptyState title="Report history is coming later" description="After reporting is available, you’ll be able to check the status of your submissions here.">
        <FutureControl label="Submit a report" />
      </EmptyState>
    </AppScreen>
  );
}
