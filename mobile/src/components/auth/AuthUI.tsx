import { GradientPanel } from "@/components/ui/GradientPanel";
import { useState, type PropsWithChildren } from "react";
import {
  ActivityIndicator,
  Animated,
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
import { MotionSurface, useReducedMotion } from "@/components/ui/MotionSurface";
import { palette as c } from "@/constants/accesslyn";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <View style={[s.brand, compact && { marginBottom: 0 }]}>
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
            <GradientPanel style={s.story}>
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
              <View style={s.storyFeatures}>
                <View style={s.feature}><Text style={s.featureIcon}>↗</Text><Text style={s.featureText}>Discover local care</Text></View>
                <View style={s.feature}><Text style={s.featureIcon}>＋</Text><Text style={s.featureText}>Share what you know</Text></View>
                <View style={s.feature}><Text style={s.featureIcon}>✓</Text><Text style={s.featureText}>Make access better</Text></View>
              </View>
              <Text style={s.storyFooter}>
                COMMUNITY POWERED · YEREVAN, ARMENIA
              </Text>
            </GradientPanel>
          )}
          <GradientPanel style={[s.formSide, wide && { padding: 48 }]}>
            <MotionSurface style={s.form}>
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
            </MotionSurface>
          </GradientPanel>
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
          onFocus={event => {setFocused(true); props.onFocus?.(event);}}
          onBlur={event => {setFocused(false); props.onBlur?.(event);}}
          placeholderTextColor="#758888"
          style={[s.input, props.multiline && {minHeight:112, textAlignVertical:"top"}]}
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
  disabled = false,
  secondary = false,
  compact = false,
  selected = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  secondary?: boolean;
  compact?: boolean;
  selected?: boolean;
}) {
  const [focused,setFocused] = useState(false);
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const animate = (value:number) => {
    scale.stopAnimation();
    if(reduced) {scale.setValue(1);return;}
    Animated.timing(scale,{toValue:value,duration:110,useNativeDriver:Platform.OS!=="web"}).start();
  };
  return (
    <Animated.View style={{flexGrow:compact?0:1, width:compact?undefined:"100%", alignSelf:"stretch",transform:[{scale}]}}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy || disabled, busy, ...(compact ? {selected} : {}) }}
      disabled={busy || disabled}
      onPress={onPress}
      onPressIn={()=>animate(0.985)}
      onPressOut={()=>animate(1)}
      onFocus={()=>setFocused(true)}
      onBlur={()=>setFocused(false)}
      style={({ hovered }) => [
        s.action, secondary && s.secondary, compact && s.compact,
        selected && s.selected, hovered && !busy && !disabled && s.actionHover,
        focused && s.focusRing,
        { opacity: busy || disabled ? 0.65 : 1 },
      ]}
    >
      {busy ? (
        <View style={s.busyRow}><ActivityIndicator color={secondary ? c.tealDark : c.white} /><Text style={[s.actionText, secondary && {color:c.tealDark}]}>Please wait…</Text></View>
      ) : (
        <Text style={[s.actionText, secondary && { color: c.tealDark }, compact && s.compactText, selected && {color:c.tealDark}]}>
          {label}
        </Text>
      )}
    </Pressable>
    </Animated.View>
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
  wide: { flexDirection: "row", minHeight: "100%" },
  story: {
    backgroundColor: "#4940D7",
    flex: 1,
    padding: 60,
    overflow: "hidden",
    justifyContent: "center",
  },
  tag: { color: "#E2E8FF", fontSize: 12, fontWeight: "700", letterSpacing: 2 },
  hero: {
    fontSize: 62,
    lineHeight: 66,
    letterSpacing: -3,
    color: "#FFFFFF",
    fontWeight: "700",
    marginTop: 28,
  },
  storyCopy: { color: "#E8EBFF", fontSize: 18, lineHeight: 28, marginTop: 24 },
  storyFooter: {
    color: "#D2DBFF",
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1.4,
    marginTop: 34,
  },
  scene: { height: 190, marginTop: 32, transform: [{ scale: 0.9 }], alignSelf: "flex-start", width: 330 },
  building: {
    width: 160,
    height: 150,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    position: "absolute",
    left: 18,
    top: 0,
    borderWidth: 1,
    borderColor: "#DADEFC",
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
    backgroundColor: "#D1DDFF",
    borderRadius: 4,
  },
  door: {
    height: 44,
    width: 32,
    backgroundColor: "#8274E9",
    alignSelf: "center",
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  ramp: {
    height: 12,
    width: 190,
    backgroundColor: "#AFABF4",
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
  formSide: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#F5F7FE" },
  form: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    padding: 26,
    backgroundColor: c.white,
    borderRadius: 28,
    boxShadow: "0 16px 48px rgba(30,24,90,0.14)",
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 40,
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
    backgroundColor: "#9CCFFF",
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
  fields: { gap: 20, marginTop: 30 },
  label: { color: c.ink, fontSize: 14, fontWeight: "600" },
  inputRow: {
    borderColor: c.border,
    borderWidth: 1.5,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.white,
  },
  inputFocus: { borderColor: c.teal, boxShadow: "0 0 0 3px rgba(89,66,233,0.12)" },
  input: { flex: 1, padding: 15, minHeight: 52, fontSize: 16, color: c.ink },
  reveal: {
    minHeight: 48,
    minWidth: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  revealText: { color: c.teal, fontSize: 12, fontWeight: "700" },
  action: {
    flexGrow: 1,
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: c.teal,
    boxShadow: "0 3px 8px rgba(67,48,191,0.16)",
  },
  secondary: { backgroundColor: "#F2F0FF", borderColor: "#D8D3FB", borderWidth: 1, boxShadow: "none" },
  compact: { minHeight: 44, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, alignSelf: "stretch" },
  compactText: {fontSize: 13, lineHeight: 19},
  selected: {backgroundColor: c.mint, borderColor:c.teal},
  actionHover: {borderColor:c.tealDark, boxShadow:"0 4px 12px rgba(67,48,191,0.16)"},
  focusRing: {outlineStyle:"solid", outlineWidth:3, outlineColor:"#A9A0FF", outlineOffset:3},
  busyRow: {flexDirection:"row", gap:10, alignItems:"center"},
  storyFeatures: {gap:12, marginTop:32},
  feature: {flexDirection:"row",alignItems:"center",gap:14},
  featureIcon: {color:"#DFE7FF",fontSize:12,fontWeight:"700",borderWidth:1,borderColor:"#8E8AF0",borderRadius:10,padding:9},
  featureText: {color:"#EEF1FF",fontSize:14,fontWeight:"500"},
  actionText: { color: c.white, fontSize: 15, lineHeight:22, fontWeight: "700", textAlign:"center" },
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
