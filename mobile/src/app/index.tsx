import { Redirect } from "expo-router";
import { useState } from "react";
import {
  AuthFrame,
  Action,
  Notice,
  LoadingScreen,
} from "@/components/auth/AuthUI";
import { useAuth } from "@/contexts/AuthContext";
import { homeForRole } from "@/lib/auth-rules";
import { signOut } from "@/services/authService";

export default function Entry() {
  const { session, profile, error, retry, loading } = useAuth();
  const [signOutError, setSignOutError] = useState("");
  if (loading) return <LoadingScreen />;
  if (error)
    return (
      <AuthFrame
        eyebrow="LET’S RECONNECT"
        title="A little pause."
        subtitle="Your account is safe. We need to reconnect before continuing."
      >
        <Notice text={error} error />
        <Action label="Try again" onPress={retry} />
        {session && (
          <Action
            label="Sign out"
            secondary
            onPress={() => {
              void signOut().catch((e) => setSignOutError(e.message));
            }}
          />
        )}
        {signOutError && <Notice error text={signOutError} />}
      </AuthFrame>
    );
  return (
    <Redirect
      href={session && profile ? homeForRole(profile.role) : "/(auth)/login"}
    />
  );
}
