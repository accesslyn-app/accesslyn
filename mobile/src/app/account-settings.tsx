import { useRef, useState } from "react";
import { Text } from "react-native";
import { useAuth } from "@/contexts/AuthContext";
import { AppCard, AppScreen, appScreenStyles as styles } from "@/components/layout/AppScreen";
import { WorkspaceLink } from "@/components/layout/WorkspaceLinks";
import { Action, Field, Notice } from "@/components/auth/AuthUI";
import { changeEmail, changePassword, requestPasswordReset, signOut } from "@/services/authService";
import { emailIsValid, passwordError } from "@/lib/auth-rules";

export default function AccountSettings() {
  const { session, profile } = useAuth();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [email, setEmail] = useState("");
  const [confirmEmail, setConfirmEmail] = useState(false);
  const [pendingEmail, setPendingEmail] = useState(session?.user.new_email ?? "");
  const [busy, setBusy] = useState<string>();
  const locked = useRef(false);
  const [notice, setNotice] = useState<{ section: string; text: string; error?: boolean }>();
  async function perform(section: string, work: () => Promise<void>, success: string) {
    if (locked.current) return;
    locked.current = true; setBusy(section); setNotice(undefined);
    try { await work(); setNotice({ section, text: success }); }
    catch (error) { setNotice({ section, text: error instanceof Error ? error.message : "Please try again.", error: true }); }
    finally { locked.current = false; setBusy(undefined); }
  }
  const message = (section: string) => notice?.section === section ? <Notice text={notice.text} error={notice.error} /> : null;
  function savePassword() {
    const problem = !current ? "Enter your current password." : passwordError(password) ||
      (password !== confirm ? "Your passwords do not match." : password === current ? "Choose a different new password." : null);
    if (problem) { setNotice({ section: "password", text: problem, error: true }); return; }
    void perform("password", async () => {
      await changePassword(current, password);
      setCurrent(""); setPassword(""); setConfirm("");
    }, "Password updated. Use your new password the next time you sign in.");
  }
  function prepareEmail() {
    if (!emailIsValid(email) || email.trim().toLowerCase() === session?.user.email?.toLowerCase()) {
      setNotice({ section: "email", text: "Enter a valid email address different from your current address.", error: true }); return;
    }
    setNotice(undefined); setConfirmEmail(true);
  }
  return <AppScreen admin={profile?.role === "admin"} title="Account settings" description="Keep your sign-in details up to date and your account secure.">
    <WorkspaceLink href={profile?.role === "admin" ? "/(admin)/admin-profile" : "/(user)/profile"} label="Back to profile" />
    <AppCard title="Change password">
      <Text style={styles.body}>Confirm your current password before choosing a new one. Use at least 8 characters and avoid passwords you use elsewhere.</Text>
      <Field label="Current password" password autoComplete="current-password" autoCapitalize="none" value={current} onChangeText={setCurrent} editable={!busy} />
      <Field label="New password" password autoComplete="new-password" autoCapitalize="none" value={password} onChangeText={setPassword} editable={!busy} />
      <Field label="Confirm new password" password autoComplete="new-password" autoCapitalize="none" value={confirm} onChangeText={setConfirm} editable={!busy} />
      {message("password")}
      <Action label="Update password" disabled={!!busy} busy={busy === "password"} onPress={savePassword} />
    </AppCard>
    <AppCard title="Password reset email">
      <Text style={styles.body}>Forgot your current password? Send a secure reset link to {session?.user.email || "your account email"}. Open the link in the browser where you requested it.</Text>
      {message("reset")}
      <Action secondary label="Send password reset email" disabled={!!busy || !session?.user.email} busy={busy === "reset"} onPress={() => void perform("reset", () => requestPasswordReset(session!.user.email!), "Reset requested. Check your inbox and spam folder. If no email arrives, wait before requesting another.")} />
    </AppCard>
    <AppCard title="Email address">
      <Text style={styles.body}>Current email: {session?.user.email || "Unavailable"}</Text>
      {!!pendingEmail && <Notice text={`Pending email: ${pendingEmail}. Follow the confirmation instructions sent to your email addresses. Your current email stays in use until the change is confirmed.`} />}
      <Text style={styles.body}>Changing your email requires confirmation. Supabase may ask you to confirm both your current and new addresses. Check both inboxes and keep this page open.</Text>
      <Field label="New email address" keyboardType="email-address" autoComplete="email" autoCapitalize="none" value={email} editable={!busy && !confirmEmail} onChangeText={setEmail} maxLength={254} />
      {confirmEmail ? <>
        <Notice text={`Send email-change confirmation for ${email.trim()}? Verify the address carefully before continuing.`} />
        <Action label="Confirm email change" disabled={!!busy} busy={busy === "email"} onPress={() => void perform("email", async () => {
          await changeEmail(email); setPendingEmail(email.trim()); setEmail(""); setConfirmEmail(false);
        }, "Email change requested. Follow the instructions in both inboxes. Your sign-in email changes only after confirmation.")} />
        <Action secondary label="Cancel email change" disabled={!!busy} onPress={() => setConfirmEmail(false)} />
      </> : <Action label="Review email change" disabled={!!busy} onPress={prepareEmail} />}
      {message("email")}
    </AppCard>
    <AppCard title="Sign out">
      <Text style={styles.body}>Sign out of Accesslyn on this browser or device. You will need your email and password to return.</Text>
      {message("signout")}
      <Action secondary label="Sign out of this device" disabled={!!busy} busy={busy === "signout"} onPress={() => void perform("signout", signOut, "Signed out.")} />
    </AppCard>
  </AppScreen>;
}
