import { useEffect, useState } from "react";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import { completeEmailLink, parseEmailLink, type EmailLink, type LinkResult } from "@/services/authCallbackService";
import { AuthFrame, Notice, TextLink, LoadingScreen, Action } from "@/components/auth/AuthUI";

export default function AuthCallback() {
  const params = useLocalSearchParams<EmailLink>();
  const url = Linking.useLinkingURL();
  const { profile, loading, error: profileError, retry } = useAuth();
  const [result, setResult] = useState<LinkResult>();
  // Freeze the incoming payload before removing sensitive values from the URL.
  const [link] = useState(() => parseEmailLink(url, params));
  useEffect(() => {
    let active = true;
    void completeEmailLink(link).then(value => {
      if (!active) return;
      setResult(value);
      router.setParams({ "#": undefined, code: undefined, token_hash: undefined, type: undefined, next: undefined, error: undefined, error_code: undefined, error_description: undefined, access_token: undefined, refresh_token: undefined });
    });
    return () => { active = false; };
  }, [link]);
  useEffect(() => {
    if (result?.kind === "complete" && profile && !loading)
      router.replace(result.recovery ? "/update-password" : "/");
  }, [result, profile, loading]);

  if (result?.kind === "complete" && profileError) return <AuthFrame eyebrow="LET’S RECONNECT" title="We couldn’t load your profile." subtitle="Please retry your connection to continue.">
    <Notice text={profileError} error /><Action label="Try again" onPress={retry} /><TextLink href="/">Back to Accesslyn</TextLink>
  </AuthFrame>;
  if (!result || result.kind === "complete") return <LoadingScreen />;
  if (result.kind === "signin") return <AuthFrame eyebrow="CONTINUE TO ACCESSLYN" title="Sign in to continue." subtitle="Your email link has been opened. Sign in to check your account status.">
    <Notice text="If your email is already confirmed, you can sign in now. A link opened in another browser cannot automatically sign you in. If confirmation is still needed, request a new email from the sign-in screen." />
    <Action label="Continue to Accesslyn" onPress={() => router.replace("/")} />
  </AuthFrame>;
  return <AuthFrame eyebrow="LET’S TRY THAT AGAIN" title="Request a fresh link." subtitle="This link could not start a secure session.">
    <Notice text="The link may have expired, already been used, or been opened in another browser. Request a new confirmation or password reset email and open its latest link where you made the request." error />
    <TextLink href="/">Back to Accesslyn</TextLink>
  </AuthFrame>;
}
