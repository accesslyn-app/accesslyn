import { useState } from "react";
import { router } from "expo-router";
import { AuthFrame, Field, Action, Notice } from "@/components/auth/AuthUI";
import { updatePassword, signOut } from "@/services/authService";
import { passwordError } from "@/lib/auth-rules";
export default function UpdatePassword() {
  const [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit() {
    if (busy) return;
    const problem =
      passwordError(password) ||
      (password !== confirm ? "Your passwords do not match." : null);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await updatePassword(password);
      await signOut();
      router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthFrame
      eyebrow="A FRESH START"
      title="Choose a new password."
      subtitle="After saving, sign in again with your new password."
    >
      <Field
        label="New password"
        password
        value={password}
        onChangeText={setPassword}
        autoComplete="new-password"
        autoCapitalize="none"
        editable={!busy}
      />
      <Field
        label="Confirm new password"
        password
        value={confirm}
        onChangeText={setConfirm}
        autoComplete="new-password"
        autoCapitalize="none"
        editable={!busy}
      />
      {!!error && <Notice text={error} error />}
      <Action
        label="Save new password"
        busy={busy}
        onPress={() => void submit()}
      />
    </AuthFrame>
  );
}
