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
import { signIn } from "@/services/authService";
import { emailIsValid } from "@/lib/auth-rules";
export default function Login() {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState("");
  async function submit() {
    if (busy) return;
    if (!emailIsValid(email) || !password) {
      setError("Enter a valid email address and your password.");
      return;
    }
    setBusy(true);
    setError("");
    setSent("");
    try {
      const outcome = await signIn(email, password);
      if (outcome === "confirmation-required") {
        setPassword("");
        setSent("Check your inbox and spam folder for your confirmation email. Open its latest link, then sign in. No extra email request is needed.");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthFrame
      eyebrow="A COMMUNITY WITHOUT BARRIERS"
      title="Good to see you."
      subtitle="Sign in to take your next step with Accesslyn."
    >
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
        placeholder="Enter your password"
        autoCapitalize="none"
        autoComplete="current-password"
        onSubmitEditing={() => void submit()}
        editable={!busy}
      />
      <View style={{ alignItems: "flex-end", marginTop: -12 }}>
        <TextLink href="/(auth)/forgot-password">Forgot password?</TextLink>
      </View>
      {!!error && <Notice text={error} error />}
      <Action label="Sign in" busy={busy} onPress={() => void submit()} />
      {!!sent && <Notice text={sent} />}
      <View style={textStyles.row}>
        <Text style={textStyles.body}>New here?</Text>
        <TextLink href="/(auth)/register">Join the community</TextLink>
      </View>
    </AuthFrame>
  );
}
