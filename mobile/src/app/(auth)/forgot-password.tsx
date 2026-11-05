import { useState } from "react";
import {
  AuthFrame,
  Field,
  Action,
  Notice,
  TextLink,
} from "@/components/auth/AuthUI";
import { requestPasswordReset } from "@/services/authService";
import { emailIsValid } from "@/lib/auth-rules";
export default function ForgotPassword() {
  const [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  async function submit() {
    if (busy) return;
    if (!emailIsValid(email)) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthFrame
      eyebrow="LET’S GET YOU BACK"
      title={sent ? "Check your email." : "Forgot your password?"}
      subtitle="A fresh start is just a few steps away."
    >
      {sent ? (
        <Notice text="If an account exists for this address, you’ll receive a password reset email. Open the link on this device to continue." />
      ) : (
        <>
          <Field
            label="Email address"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            placeholder="you@example.com"
            editable={!busy}
          />
          {!!error && <Notice error text={error} />}
          <Action
            label="Send reset link"
            busy={busy}
            onPress={() => void submit()}
          />
        </>
      )}
      <TextLink href="/(auth)/login">Back to sign in</TextLink>
    </AuthFrame>
  );
}
