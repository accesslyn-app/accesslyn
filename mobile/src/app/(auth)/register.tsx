import { useState } from "react";
import { Text, View } from "react-native";
import {
  AuthFrame,
  Field,
  Action,
  Notice,
  TextLink,
  textStyles,
} from "@/components/auth/AuthUI";
import { register } from "@/services/authService";
import { emailIsValid, passwordError } from "@/lib/auth-rules";
export default function Register() {
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  async function submit() {
    if (busy) return;
    const problem = !name.trim()
      ? "Tell us your full name."
      : !emailIsValid(email)
        ? "Enter a valid email address."
        : passwordError(password) ||
          (password !== confirm ? "Your passwords do not match." : null);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const signedIn = await register(name, email, password);
      if (!signedIn) {
        setSent(true);
        setPassword("");
        setConfirm("");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthFrame
      eyebrow="SMALL STEPS. SHARED PROGRESS."
      title={sent ? "Check your inbox." : "Everyone belongs."}
      subtitle={
        sent
          ? "Your next step is in your email."
          : "Create an account and help make access better."
      }
    >
      {sent ? (
        <>
          <Notice text="If this address can be registered, you’ll receive a confirmation email. Open it on this device to finish. Already a member? Sign in or reset your password." />
          <TextLink href="/(auth)/login">Back to sign in</TextLink>
        </>
      ) : (
        <>
          <Field
            label="Full name"
            value={name}
            onChangeText={setName}
            placeholder="Your full name"
            autoComplete="name"
            maxLength={120}
            editable={!busy}
          />
          <Field
            label="Email address"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            editable={!busy}
          />
          <Field
            label="Password"
            password
            value={password}
            onChangeText={setPassword}
            placeholder="At least 8 characters"
            autoCapitalize="none"
            autoComplete="new-password"
            editable={!busy}
          />
          <Field
            label="Confirm password"
            password
            value={confirm}
            onChangeText={setConfirm}
            placeholder="Enter it once more"
            autoCapitalize="none"
            autoComplete="new-password"
            editable={!busy}
            onSubmitEditing={() => void submit()}
          />
          {!!error && <Notice text={error} error />}
          <Action
            label="Create account"
            busy={busy}
            onPress={() => void submit()}
          />
          <Text style={[textStyles.body, { fontSize: 12 }]}>
            Your profile starts as a community member. Only authorized
            administrators can manage access.
          </Text>
          <View style={textStyles.row}>
            <Text style={textStyles.body}>Already part of Accesslyn?</Text>
            <TextLink href="/(auth)/login">Sign in</TextLink>
          </View>
        </>
      )}
    </AuthFrame>
  );
}
