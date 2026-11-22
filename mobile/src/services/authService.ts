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
let lastConfirmation: { email: string; sentAt: number } | undefined;

export async function signIn(email: string, password: string) {
  const { error } = await getSupabase().auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error?.code === "email_not_confirmed") {
    const normalized = email.trim().toLowerCase();
    if (lastConfirmation?.email !== normalized || Date.now() - lastConfirmation.sentAt >= 60000) {
      await resendConfirmation(email);
      lastConfirmation = { email: normalized, sentAt: Date.now() };
    }
    return "confirmation-required" as const;
  }
  if (error)
    throw new Error(
      "Sign-in failed. Check your email and password, and confirm your email if needed.",
    );
  return "signed-in" as const;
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

function accountFailure(error: { code?: string; status?: number }) {
  if (error.status === 429) return "Too many requests. Please wait before trying again.";
  if (error.code === "same_password") return "Choose a password different from your current password.";
  if (error.code === "weak_password") return "Choose a stronger password and try again.";
  if (error.code === "reauthentication_needed") return "For your security, sign in again or use a password reset email.";
  if (error.code === "invalid_credentials") return "Your current password is incorrect. Please try again.";
  return "Your account could not be updated. Check your connection and try again. You can also request a password reset email.";
}

export async function changePassword(currentPassword: string, password: string) {
  const auth = getSupabase().auth;
  const { data, error: userError } = await auth.getUser();
  if (userError || !data.user?.email) throw new Error("Sign in again before changing your password.");
  const { error: signInError } = await auth.signInWithPassword({ email: data.user.email, password: currentPassword });
  if (signInError) throw new Error("Your current password could not be verified. Check it and try again, or use a password reset email.");
  const { error } = await auth.updateUser({ current_password: currentPassword, password });
  if (error) throw new Error(accountFailure(error));
}

export async function changeEmail(email: string) {
  const { error } = await getSupabase().auth.updateUser({ email: email.trim() }, { emailRedirectTo: authRedirect() });
  if (error) throw new Error(accountFailure(error));
}

export async function resendConfirmation(email: string) {
  const { error } = await getSupabase().auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: authRedirect() } });
  if (error) throw new Error(error.status === 429 ? "Too many email requests. Please wait before trying again." : "We could not send the request. Please try again later.");
}
