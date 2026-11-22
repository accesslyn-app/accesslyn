import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { palette } from "@/constants/accesslyn";
import { appScreenStyles } from "./AppScreen";

export function WorkspaceLink({ href, label }: { href: Href; label: string }) {
  const back = /^back\b|^return\b/i.test(label.trim());
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={label}
        onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
        style={StyleSheet.flatten([styles.button, hovered && styles.hover, focused && styles.focus,
          pressed && styles.pressed])}>
        <View style={[styles.content, back && { flexDirection: "row-reverse" }]}>
          <Text style={styles.label}>{label}</Text>
          <View style={styles.icon}>
            <Ionicons name={back ? "arrow-back" : "arrow-forward"} size={18} color={palette.tealDark} />
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

export function FutureControl({ label }: { label: string }) {
  return <View style={appScreenStyles.control}>
    <Text style={appScreenStyles.body}>{label} · Coming later</Text>
  </View>;
}

const styles = StyleSheet.create({
  button: {
    display: "flex", flexGrow: 1, width: "100%", flexShrink: 1,
    maxWidth: "100%", minHeight: 58, borderRadius: 16, padding: 14,
    paddingLeft: 20, borderWidth: 1, borderColor: "#D8D3FB",
    backgroundColor: "#F2F0FF", textDecorationLine: "none",
    boxShadow: "0 3px 10px rgba(67,48,191,0.07)",
  },
  content: { flexDirection: "row", alignItems: "center", gap: 16, width: "100%" },
  label: { flex: 1, color: palette.tealDark, fontSize: 15, lineHeight: 22, fontWeight: "700" },
  icon: { width: 30, height: 30, borderRadius: 10, backgroundColor: "#E4DFFF",
    alignItems: "center", justifyContent: "center", flexShrink: 0 },
  hover: { backgroundColor: "#E9E5FF", borderColor: "#AAA0EF",
    boxShadow: "0 5px 16px rgba(67,48,191,0.12)" },
  focus: { outlineStyle: "solid", outlineWidth: 3, outlineColor: "#A9A0FF", outlineOffset: 3 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
});
