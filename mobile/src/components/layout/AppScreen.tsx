import type { PropsWithChildren } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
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
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Brand />
          <Text style={styles.label}>{admin ? "ADMIN WORKSPACE" : "COMMUNITY"}</Text>
        </View>
        <View style={styles.hero}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Text style={styles.body}>{description}</Text>
        </View>
        {children}
      </ScrollView>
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
  body: { color: palette.muted, fontSize: 16, lineHeight: 24 },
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
  content: { width: "100%", maxWidth: 1000, alignSelf: "center", padding: 20, paddingBottom: 32, gap: 18 },
  header: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  label: { color: palette.tealDark, fontSize: 12, fontWeight: "700", letterSpacing: 1 },
  hero: { backgroundColor: palette.mint, borderRadius: 22, padding: 24, gap: 12 },
  title: { color: palette.ink, fontSize: 32, fontWeight: "700" },
  body: appScreenStyles.body,
  card: { backgroundColor: palette.white, borderWidth: 1, borderColor: palette.border, borderRadius: 16, padding: 20, gap: 12 },
  cardTitle: { color: palette.ink, fontSize: 20, fontWeight: "700" },
});
