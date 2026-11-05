import { useEffect, useRef, useState } from "react";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";
import { useAuth } from "@/contexts/AuthContext";
import { getSupabase } from "@/lib/supabase";
import {
  AuthFrame,
  Notice,
  TextLink,
  LoadingScreen,
  Action,
} from "@/components/auth/AuthUI";

export default function AuthCallback() {
  const params = useLocalSearchParams<{
    code?: string;
    next?: string;
    error?: string;
  }>();
  const url = Linking.useLinkingURL();
  const { profile, loading, error: profileError, retry } = useAuth();
  const [destination, setDestination] = useState<
    "/" | "/update-password" | null
  >(null);
  const [exchangeError, setExchangeError] = useState("");
  const handled = useRef(false);
  const incoming = url ? new URL(url) : null;
  const code = params.code || incoming?.searchParams.get("code");
  const recovery =
    (params.next || incoming?.searchParams.get("next")) === "recovery";
  const linkError =
    params.error || incoming?.searchParams.get("error")
      ? "This link is invalid or has expired. Please request a new one."
      : !code && url && !destination
        ? "No confirmation code was found. Request a new link on this device."
        : "";

  useEffect(() => {
    if (destination && profile && !loading) router.replace(destination);
  }, [destination, profile, loading]);
  useEffect(() => {
    if (handled.current || !code || linkError) return;
    handled.current = true;
    async function complete() {
      try {
        const { error } = await getSupabase().auth.exchangeCodeForSession(
          code!,
        );
        if (error) throw error;
        setDestination(recovery ? "/update-password" : "/");
        if (Platform.OS === "web" && typeof window !== "undefined")
          window.history.replaceState({}, "", "/auth/callback");
      } catch {
        setExchangeError(
          "This link is invalid or expired, or was opened on a different device. Request a new link here.",
        );
      }
    }
    void complete();
  }, [code, linkError, recovery]);

  if (profileError)
    return (
      <AuthFrame
        eyebrow="LET’S RECONNECT"
        title="We couldn’t load your profile."
        subtitle="Your email link was processed. Please retry your connection."
      >
        <Notice text={profileError} error />
        <Action label="Try again" onPress={retry} />
        <TextLink href="/">Back to Accesslyn</TextLink>
      </AuthFrame>
    );
  const error = exchangeError || linkError;
  if (!error) return <LoadingScreen />;
  return (
    <AuthFrame
      eyebrow="LET’S TRY THAT AGAIN"
      title="We couldn’t open this link."
      subtitle="Confirmation and reset links are time limited."
    >
      <Notice text={error} error />
      <TextLink href="/">Back to Accesslyn</TextLink>
    </AuthFrame>
  );
}
