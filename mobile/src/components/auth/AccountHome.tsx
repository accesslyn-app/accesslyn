import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { signOut } from "@/services/authService";
import { palette as c } from "@/constants/accesslyn";
import { Action, Brand, Notice, TextLink } from "./AuthUI";
export function AccountHome({ admin = false }: { admin?: boolean }) {
  const { profile } = useAuth();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function leave() {
    setBusy(true);
    try {
      await signOut();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.page}>
        <View style={s.header}>
          <Brand />
          <View style={s.badge}>
            <Text style={s.badgeText}>
              {admin ? "ADMINISTRATOR" : "COMMUNITY MEMBER"}
            </Text>
          </View>
        </View>
        <View style={s.hero}>
          <Text style={s.eyebrow}>
            {admin
              ? "CARE THROUGH COLLABORATION"
              : "YOUR NEXT STEP STARTS HERE"}
          </Text>
          <Text accessibilityRole="header" style={s.title}>
            {admin
              ? "Welcome to your workspace."
              : `Hello${profile?.full_name ? ", " + profile.full_name.split(" ")[0] : ""}.\nLet’s open more doors.`}
          </Text>
          <Text style={s.copy}>
            {admin
              ? "Review with care. Keep accessibility information useful, reliable, and grounded in the community."
              : "You’re part of a community making medical care in Yerevan easier to reach."}
          </Text>
        </View>
        <Text style={s.section}>
          {admin ? "Your review workspace" : "A more connected city"}
        </Text>
        <View style={s.cards}>
          {(admin
            ? [
                [
                  "01",
                  "Report review",
                  "The review queue and moderation tools are coming in a later update.",
                ],
                [
                  "02",
                  "Facility management",
                  "Facility editing and verification tools will appear here.",
                ],
                [
                  "03",
                  "Community trust",
                  "Audit records are protected by the database’s administrator permissions.",
                ],
              ]
            : [
                [
                  "01",
                  "Discover accessible care",
                  "A map of medical facilities and accessibility details is on its way.",
                ],
                [
                  "02",
                  "Share what you know",
                  "Report submission and photo uploads are coming in a later update.",
                ],
                [
                  "03",
                  "Make access better",
                  "Your local knowledge will help others plan their next visit.",
                ],
              ]
          ).map(([number, title, copy]) => (
            <View key={number} style={s.card}>
              <Text style={s.number}>{number}</Text>
              <Text style={s.cardTitle}>{title}</Text>
              <Text style={s.cardCopy}>{copy}</Text>
              <Text style={s.coming}>
                {admin && number === "03" ? "SECURE BY DESIGN" : "COMING NEXT"}
              </Text>
            </View>
          ))}
        </View>
        <View style={s.account}>
          <Text style={s.accountTitle}>Your account</Text>
          <Text style={s.copy}>
            {profile?.full_name || "Accesslyn community member"}
          </Text>
          <Text style={s.small}>
            {admin ? "Administrator" : "Community member"} · Connected to
            Accesslyn
          </Text>
          {profile?.role === "admin" && (
            <TextLink href={admin ? "/(user)/home" : "/(admin)/dashboard"}>
              {admin ? "Go to community home" : "Open administrator workspace"}
            </TextLink>
          )}
          <View style={{ maxWidth: 250, marginTop: 18 }}>
            <Action
              label="Sign out"
              secondary
              busy={busy}
              onPress={() => void leave()}
            />
          </View>
          {!!error && <Notice text={error} error />}
        </View>
        <Text style={s.footer}>ACCESSLYN · BETTER ACCESS, TOGETHER.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.paper },
  page: {
    padding: 28,
    paddingBottom: 50,
    maxWidth: 1120,
    width: "100%",
    alignSelf: "center",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
  },
  badge: {
    backgroundColor: c.mint,
    borderRadius: 30,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 30,
  },
  badgeText: {
    color: c.teal,
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: "700",
  },
  hero: {
    backgroundColor: "#DCEDE2",
    padding: 30,
    borderRadius: 22,
    marginTop: 12,
  },
  eyebrow: {
    color: c.teal,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.5,
  },
  title: {
    color: c.ink,
    fontWeight: "700",
    fontSize: 34,
    lineHeight: 43,
    letterSpacing: -1,
    marginTop: 18,
    maxWidth: 650,
  },
  copy: {
    color: c.muted,
    fontSize: 16,
    lineHeight: 25,
    marginTop: 14,
    maxWidth: 620,
  },
  section: {
    color: c.ink,
    fontSize: 22,
    fontWeight: "700",
    marginTop: 38,
    marginBottom: 20,
  },
  cards: { flexDirection: "row", gap: 18, flexWrap: "wrap" },
  card: {
    backgroundColor: c.white,
    padding: 24,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    flexGrow: 1,
    flexBasis: 270,
  },
  number: { color: c.teal, fontSize: 12, fontWeight: "700", marginBottom: 24 },
  cardTitle: { color: c.ink, fontWeight: "600", fontSize: 20 },
  cardCopy: { color: c.muted, lineHeight: 23, fontSize: 15, marginTop: 12 },
  coming: {
    color: c.teal,
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: "700",
    marginTop: 24,
  },
  account: {
    marginTop: 32,
    padding: 24,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 18,
  },
  accountTitle: { color: c.ink, fontSize: 19, fontWeight: "600" },
  small: { color: c.muted, fontSize: 13, marginTop: 8 },
  footer: {
    color: c.muted,
    fontSize: 10,
    letterSpacing: 1.4,
    marginTop: 38,
    textAlign: "center",
  },
});
