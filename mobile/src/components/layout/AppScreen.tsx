import type { PropsWithChildren } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MotionSurface } from "@/components/ui/MotionSurface";
import { Brand } from "@/components/auth/AuthUI";
import { GradientPanel } from "@/components/ui/GradientPanel";
import { LinearGradient } from "expo-linear-gradient";
import { palette } from "@/constants/accesslyn";

type ScreenProps = PropsWithChildren<{
  title: string;
  description: string;
  admin?: boolean;
}>;

export function AppScreen({ title, description, admin, children }: ScreenProps) {
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safe}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}>
        <LinearGradient colors={["#EDF2FF", "#F8F9FF", "#F1EDFF"]}
          style={StyleSheet.absoluteFill} />
        <View style={styles.backgroundOrb} />
        <View style={styles.backgroundRing} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}><MotionSurface style={{gap:24}}>
        <View style={styles.header}>
          <Brand compact />
          <Text style={styles.label}>{admin ? "ADMIN WORKSPACE" : "COMMUNITY"}</Text>
        </View>
        <GradientPanel style={styles.hero}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Text style={styles.heroBody}>{description}</Text>
        </GradientPanel>
        {children}
      </MotionSurface></ScrollView>
    </SafeAreaView>
  );
}

export function AppCard({ title, children }: PropsWithChildren<{ title: string }>) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function EmptyState({ title, description, children }: PropsWithChildren<{
  title: string;
  description: string;
}>) {
  return (
    <AppCard title={title}>
      <Text style={styles.body}>{description}</Text>
      {children}
    </AppCard>
  );
}

export const appScreenStyles = StyleSheet.create({
  body: { color: palette.muted, fontSize: 15, lineHeight: 24 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  control: {
    minHeight: 48, justifyContent: "center", paddingHorizontal: 16,
    borderWidth: 1, borderColor: palette.border, borderRadius: 12,
    backgroundColor: palette.white,
  },
  link: { color: palette.tealDark, fontWeight: "700" },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.paper },
  backgroundOrb: { position: "absolute", right: -140, top: 220, width: 420, height: 420,
    borderRadius: 210, backgroundColor: "rgba(111,87,238,0.045)" },
  backgroundRing: { position: "absolute", left: -180, bottom: -100, width: 480, height: 480,
    borderRadius: 240, borderWidth: 70, borderColor: "rgba(69,137,239,0.035)" },
  content: { width: "100%", maxWidth: 1160, alignSelf: "center", padding: 20, paddingBottom: 56 },
  header: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  label: { color: palette.tealDark, fontSize: 12, fontWeight: "700", letterSpacing: 1 },
  hero: { borderRadius: 28, padding: 30, gap: 12, minHeight: 180, justifyContent: "center",
    boxShadow: "0 12px 32px rgba(73,55,196,0.18)" },
  title: { color: palette.white, fontSize: 32, lineHeight: 40, letterSpacing: -1, fontWeight: "700" },
  heroBody: { color: "#EEF1FF", fontSize: 16, lineHeight: 25, maxWidth: 720 },
  body: appScreenStyles.body,
  card: { backgroundColor: palette.white, borderWidth: 1, borderColor: "#E2E6F5", borderRadius: 24, padding: 24, gap: 16, boxShadow:"0 3px 18px rgba(44,54,114,0.055)" },
  cardTitle: { color: palette.ink, fontSize: 18, lineHeight:26, letterSpacing:-0.3, fontWeight: "700" },
});
