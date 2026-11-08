import type { PropsWithChildren } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MotionSurface } from "@/components/ui/MotionSurface";
import { Brand } from "@/components/auth/AuthUI";
import { palette } from "@/constants/accesslyn";

type ScreenProps = PropsWithChildren<{
  title: string;
  description: string;
  admin?: boolean;
}>;

export function AppScreen({ title, description, admin, children }: ScreenProps) {
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safe}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}><MotionSurface style={{gap:20}}>
        <View style={styles.header}>
          <Brand />
          <Text style={styles.label}>{admin ? "ADMIN WORKSPACE" : "COMMUNITY"}</Text>
        </View>
        <View style={styles.hero}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Text style={styles.body}>{description}</Text>
        </View>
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
  content: { width: "100%", maxWidth: 1100, alignSelf: "center", padding: 20, paddingBottom: 40 },
  header: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  label: { color: palette.tealDark, fontSize: 12, fontWeight: "700", letterSpacing: 1 },
  hero: { backgroundColor: palette.white, borderRadius: 24, padding: 28, gap: 12, borderWidth:1, borderColor:palette.border, borderLeftWidth:5, borderLeftColor:palette.teal },
  title: { color: palette.ink, fontSize: 32, lineHeight:40, letterSpacing:-1, fontWeight: "700" },
  body: appScreenStyles.body,
  card: { backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border, borderRadius: 20, padding: 22, gap: 16, boxShadow:"0 3px 18px rgba(20,47,50,0.035)" },
  cardTitle: { color: palette.ink, fontSize: 18, lineHeight:26, letterSpacing:-0.3, fontWeight: "700" },
});
