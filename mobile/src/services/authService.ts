import * as Linking from "expo-linking";
import { Platform } from "react-native";
import { getSupabase } from "@/lib/supabase";

function signupFailure(error: { code?: string; status?: number }) {
  if (error.code === 'over_email_send_rate_limit' || error.status === 429)
    return 'Too many email requests. Please wait before trying again. If your account is already confirmed, use Sign in.';
  if (error.code === 'email_address_not_authorized')
    return 'Email delivery is not available for this address yet. Please contact the Accesslyn administrator.';
  if (error.code === 'weak_password')
    return 'Choose a stronger password, then try again.';
  if (error.status === 0)
    return 'We could not connect. Check your internet connection and try again.';
  return 'We could not complete registration. If you already have an account, sign in or reset your password. Otherwise, try again later.';
}

export function authRedirect(recovery = false) {
  const next = recovery ? "recovery" : "welcome";
  const path = `auth/callback?next=${next}`;
  return Platform.OS === "web" && typeof window !== "undefined"
    ? `${window.location.origin}/${path}`
    : Linking.createURL("auth/callback", {
        scheme: "accesslyn",
        queryParams: { next },
      });
}
export async function signIn(email: string, password: string) {
  const { error } = await getSupabase().auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error)
    throw new Error(
      "Sign-in failed. Check your email and password, and confirm your email if needed.",
    );
}
export async function register(
  fullName: string,
  email: string,
  password: string,
) {
  const { data, error } = await getSupabase().auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { full_name: fullName.trim() },
      emailRedirectTo: authRedirect(),
    },
  });
  if (error) throw new Error(signupFailure(error));
  return !!data.session;
}
export async function requestPasswordReset(email: string) {
  const { error } = await getSupabase().auth.resetPasswordForEmail(
    email.trim(),
    { redirectTo: authRedirect(true) },
  );
  if (error) throw new Error(error.status === 429
    ? 'Too many email requests. Please wait before requesting another reset link.'
    : 'We could not send the request. Check your connection and try again later.');
}
export async function updatePassword(password: string) {
  const { error } = await getSupabase().auth.updateUser({ password });
  if (error)
    throw new Error(
      "We could not update the password. Request a fresh reset link and try again.",
    );
}
export async function signOut() {
  const { error } = await getSupabase().auth.signOut({ scope: "local" });
  if (error) throw new Error("Sign-out could not finish. Please try again.");
}
