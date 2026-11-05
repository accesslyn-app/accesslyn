import { AppScreen, EmptyState } from "@/components/layout/AppScreen";

export default function ReviewReports() {
  return (
    <AppScreen admin title="Review Reports" description="Review accessibility observations submitted by the community.">
      <EmptyState title="The review queue is coming later" description="Pending reports and their review status will appear here when the moderation workflow is available." />
    </AppScreen>
  );
}
