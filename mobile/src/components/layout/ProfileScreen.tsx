import { useState } from "react";
import { Text, View } from "react-native";
import { Action, Notice } from "@/components/auth/AuthUI";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { getBackendProfile } from "@/services/backendService";
import { signOut } from "@/services/authService";
import { AppCard, AppScreen, appScreenStyles as styles } from "./AppScreen";
import { WorkspaceLink } from "./WorkspaceLinks";

export function ProfileScreen({ admin = false }: { admin?: boolean }) {
  const { profile, session } = useAuth();
  const account = useBackendRequest(getBackendProfile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function leave() {
    setError("");
    setBusy(true);
    try {
      await signOut();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not sign out. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppScreen admin={admin} title={admin ? "Admin Profile" : "Profile"} description="Your Accesslyn account and workspace access.">
      <AppCard title="Account details">
        {account.result.kind === "loading" && (
          <Text accessibilityLiveRegion="polite" style={styles.body}>Loading your profile…</Text>
        )}
        {account.result.kind === "error" && (
          <>
            <Notice text={account.result.message} error />
            <Action label="Retry profile" secondary onPress={account.retry} />
          </>
        )}
        {account.result.kind === "success" && (
          <>
            <Text style={styles.body}>Name: {account.result.data.full_name?.trim() || "Name unavailable"}</Text>
            <Text style={styles.body}>Email: {session?.user.email || "Email unavailable"}</Text>
            <Text style={styles.body}>Role: {account.result.data.role === "admin" ? "Administrator" : "Community member"}</Text>
          </>
        )}
        {profile?.role === "admin" && (
          <View style={styles.row}>
            <WorkspaceLink
              href={admin ? "/(user)/home" : "/(admin)/dashboard"}
              label={admin ? "Open community workspace" : "Open admin workspace"}
            />
          </View>
        )}
        <View style={{ maxWidth: 280 }}>
          <Action secondary label="Sign out" busy={busy} onPress={() => void leave()} />
        </View>
        {!!error && <Notice error text={error} />}
      </AppCard>
    </AppScreen>
  );
}
