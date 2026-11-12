import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { useReducedMotion } from "@/components/ui/MotionSurface";
import { canOpenAdmin } from "@/lib/auth-rules";

function Routes() {
  const reduced = useReducedMotion();
  const { session, profile, loading } = useAuth();
  return (
    <Stack screenOptions={{ headerShown: false, animation: reduced ? "none" : "fade", animationDuration: 180 }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="auth/callback" />
      <Stack.Protected guard={!session && !loading}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      {/* Keep incoming workspace URLs while auth loads. WorkspaceTabs shows only
          the loading screen until these guards can evaluate the profile. */}
      <Stack.Protected guard={loading || (!!session && !!profile)}>
        <Stack.Screen name="(user)" />
        <Stack.Screen name="facilities/[id]" />
        <Stack.Screen name="facilities/[id]/report" />
        <Stack.Screen name="reports/[id]" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !!profile && !loading}>
        <Stack.Screen name="update-password" />
      </Stack.Protected>
      <Stack.Protected
        guard={loading || (!!session && canOpenAdmin(profile?.role))}
      >
        <Stack.Screen name="(admin)" />
        <Stack.Screen name="review-reports/[id]" />
        <Stack.Screen name="publication-queue/index" />
        <Stack.Screen name="publication-queue/[id]" />
        <Stack.Screen name="publication-history" />
        <Stack.Screen name="ontology-evaluations/index" />
        <Stack.Screen name="accessibility-scoring/index" />
        <Stack.Screen name="integration-acceptance/index" />
        <Stack.Screen name="integration-acceptance/runs/[runId]" />
        <Stack.Screen name="integration-acceptance/readiness/[reportId]" />
        <Stack.Screen name="facility-quality/index" />
        <Stack.Screen name="facility-reconciliation/index" />
        <Stack.Screen name="facility-reconciliation/analytics" />
        <Stack.Screen name="facility-reconciliation/escalations" />
        <Stack.Screen name="demonstration-readiness" />
        <Stack.Screen name="facility-reconciliation/cases/[caseId]" />
        <Stack.Screen name="facility-reconciliation/proposals/[proposalId]" />
        <Stack.Screen name="facility-quality/duplicates" />
        <Stack.Screen name="facility-quality/findings/[findingId]" />
        <Stack.Screen name="remediation-analytics" />
        <Stack.Screen name="internal-readiness" />
        <Stack.Screen name="remediations/index" />
        <Stack.Screen name="remediations/[id]" />
        <Stack.Screen name="scoring-reviews/index" />
        <Stack.Screen name="scoring-reviews/[id]" />
        <Stack.Screen name="scoring-reviews/items/[id]" />
        <Stack.Screen name="accessibility-scoring/[id]" />
        <Stack.Screen name="verification-automation" />
        <Stack.Screen name="ontology-evaluations/[id]" />
      </Stack.Protected>
    </Stack>
  );
}
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Routes />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
