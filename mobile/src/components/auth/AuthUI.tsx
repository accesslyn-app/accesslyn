import { useState, type PropsWithChildren } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link, type Href } from "expo-router";
import { palette as c } from "@/constants/accesslyn";

export function Brand() {
  return (
    <View style={s.brand}>
      <View style={s.mark}>
        <Text style={s.markText}>a</Text>
        <View style={s.markDot} />
      </View>
      <Text style={s.brandName}>
        accesslyn<Text style={{ color: c.teal }}>.</Text>
      </Text>
    </View>
  );
}
export function AuthFrame({
  children,
  eyebrow,
  title,
  subtitle,
}: PropsWithChildren<{ eyebrow: string; title: string; subtitle: string }>) {
  const wide = useWindowDimensions().width >= 950;
  return (
    <SafeAreaView style={s.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[s.page, wide && s.wide]}
          keyboardShouldPersistTaps="handled"
        >
          {wide && (
            <View style={s.story}>
              <Text style={s.tag}>ACCESS STARTS WITH US</Text>
              <Text style={s.hero}>
                A more{`\n`}accessible{`\n`}everyday.
              </Text>
              <Text style={s.storyCopy}>
                Better information. More confidence.{`\n`}Help make medical care
                in Yerevan{`\n`}easier to reach, for everyone.
              </Text>
              <View
                accessible
                accessibilityLabel="Community accessibility illustration"
                style={s.scene}
              >
                <View style={s.building}>
                  <Text style={s.cross}>+</Text>
                  <View style={s.windows}>
                    <View style={s.window} />
                    <View style={s.window} />
                    <View style={s.window} />
                  </View>
                  <View style={s.door} />
                </View>
                <View style={s.ramp} />
                <View style={s.person}>
                  <Text style={s.personText}>↗</Text>
                </View>
                <View style={s.sceneLabel}>
                  <Text style={{ color: c.ink, fontWeight: "600" }}>
                    Designed for belonging
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 3 }}>
                    One shared step at a time
                  </Text>
                </View>
              </View>
              <Text style={s.storyFooter}>
                COMMUNITY POWERED · YEREVAN, ARMENIA
              </Text>
            </View>
          )}
          <View style={[s.formSide, wide && { padding: 48 }]}>
            <View style={s.form}>
              <Brand />
              <Text style={s.eyebrow}>{eyebrow}</Text>
              <Text accessibilityRole="header" style={s.title}>
                {title}
              </Text>
              <Text style={s.subtitle}>{subtitle}</Text>
              <View style={s.fields}>{children}</View>
              <Text style={s.footer}>
                Built around people. Open to everyone.
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Field({
  label,
  password = false,
  ...props
}: TextInputProps & { label: string; password?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.inputRow, focused && s.inputFocus]}>
        <TextInput
          {...props}
          accessibilityLabel={label}
          secureTextEntry={password && !visible}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor="#758888"
          style={s.input}
        />
        {password && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? "Hide password" : "Show password"}
            onPress={() => setVisible(!visible)}
            style={s.reveal}
          >
            <Text style={s.revealText}>{visible ? "Hide" : "Show"}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
export function Action({
  label,
  onPress,
  busy = false,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.action,
        secondary && s.secondary,
        { opacity: busy || pressed ? 0.7 : 1 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={secondary ? c.teal : c.white} />
      ) : (
        <Text style={[s.actionText, secondary && { color: c.teal }]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}
export function Notice({
  text,
  error = false,
}: {
  text: string;
  error?: boolean;
}) {
  return (
    <View
      accessibilityRole={error ? "alert" : "text"}
      accessibilityLiveRegion="polite"
      style={[s.notice, error && { backgroundColor: c.errorBg }]}
    >
      <Text style={{ color: error ? c.error : c.tealDark, lineHeight: 22 }}>
        {text}
      </Text>
    </View>
  );
}
export function TextLink({
  href,
  children,
}: PropsWithChildren<{ href: Href }>) {
  return (
    <Link href={href} style={s.link}>
      {children}
    </Link>
  );
}
export function LoadingScreen() {
  return (
    <SafeAreaView style={s.center}>
      <Brand />
      <ActivityIndicator
        accessibilityLabel="Loading your account"
        color={c.teal}
        size="large"
      />
      <Text style={s.subtitle}>Getting things ready…</Text>
    </SafeAreaView>
  );
}
export const textStyles = StyleSheet.create({
  body: { color: c.muted, fontSize: 15, lineHeight: 23 },
  row: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 5,
    flexWrap: "wrap",
    alignItems: "center",
  },
});
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.paper },
  page: { flexGrow: 1 },
  wide: { flexDirection: "row", minHeight: 800 },
  story: {
    backgroundColor: "#DCEDE2",
    flex: 1,
    padding: 54,
    overflow: "hidden",
    justifyContent: "center",
  },
  tag: { color: c.tealDark, fontSize: 12, fontWeight: "700", letterSpacing: 2 },
  hero: {
    fontSize: 62,
    lineHeight: 66,
    letterSpacing: -3,
    color: c.ink,
    fontWeight: "700",
    marginTop: 28,
  },
  storyCopy: { color: "#365C56", fontSize: 18, lineHeight: 28, marginTop: 24 },
  storyFooter: {
    color: "#41685D",
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1.4,
    marginTop: 34,
  },
  scene: { height: 215, marginTop: 38 },
  building: {
    width: 160,
    height: 150,
    backgroundColor: "#FAFCF6",
    borderRadius: 14,
    position: "absolute",
    left: 18,
    top: 0,
    borderWidth: 1,
    borderColor: "#C2D8C7",
  },
  cross: {
    color: c.teal,
    fontSize: 36,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 2,
  },
  windows: { flexDirection: "row", gap: 12, padding: 18, paddingTop: 4 },
  window: {
    width: 28,
    height: 30,
    backgroundColor: "#B5D6C6",
    borderRadius: 4,
  },
  door: {
    height: 44,
    width: 32,
    backgroundColor: "#639E86",
    alignSelf: "center",
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  ramp: {
    height: 12,
    width: 190,
    backgroundColor: "#729F86",
    position: "absolute",
    left: 105,
    top: 141,
    transform: [{ rotate: "-17deg" }],
    borderRadius: 8,
  },
  person: {
    backgroundColor: c.teal,
    width: 56,
    height: 56,
    borderRadius: 28,
    position: "absolute",
    left: 236,
    top: 60,
    alignItems: "center",
    justifyContent: "center",
  },
  personText: { color: c.white, fontSize: 34 },
  sceneLabel: {
    backgroundColor: c.white,
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: 12,
    position: "absolute",
    left: 45,
    bottom: 0,
    borderWidth: 1,
    borderColor: c.border,
  },
  formSide: { flex: 1, justifyContent: "center", padding: 28 },
  form: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    paddingVertical: 24,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 36,
  },
  mark: {
    backgroundColor: c.teal,
    width: 36,
    height: 40,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  markText: {
    color: c.white,
    fontSize: 33,
    fontWeight: "700",
    lineHeight: 37,
    marginTop: -3,
  },
  markDot: {
    backgroundColor: "#BDD9A6",
    width: 6,
    height: 6,
    borderRadius: 3,
    position: "absolute",
    right: 5,
    bottom: 6,
  },
  brandName: {
    color: c.ink,
    fontWeight: "700",
    fontSize: 27,
    letterSpacing: -1,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.7,
    color: c.teal,
    marginBottom: 12,
  },
  title: {
    color: c.ink,
    fontWeight: "700",
    fontSize: 34,
    lineHeight: 41,
    letterSpacing: -1,
  },
  subtitle: { color: c.muted, fontSize: 16, lineHeight: 25, marginTop: 12 },
  fields: { gap: 21, marginTop: 32 },
  label: { color: c.ink, fontSize: 14, fontWeight: "600" },
  inputRow: {
    borderColor: c.border,
    borderWidth: 1.5,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.white,
  },
  inputFocus: { borderColor: c.teal },
  input: { flex: 1, padding: 15, minHeight: 52, fontSize: 16, color: c.ink },
  reveal: {
    minHeight: 48,
    minWidth: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  revealText: { color: c.teal, fontSize: 12, fontWeight: "700" },
  action: {
    minHeight: 54,
    borderRadius: 12,
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
    padding: 14,
  },
  secondary: { backgroundColor: c.mint, borderColor: c.border, borderWidth: 1 },
  actionText: { color: c.white, fontSize: 16, fontWeight: "600" },
  notice: { backgroundColor: c.mint, borderRadius: 10, padding: 14 },
  link: {
    color: c.teal,
    fontWeight: "600",
    fontSize: 15,
    paddingVertical: 10,
    minHeight: 44,
  },
  footer: { color: c.muted, fontSize: 12, marginTop: 36, textAlign: "center" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.paper,
    gap: 16,
    padding: 24,
  },
});
