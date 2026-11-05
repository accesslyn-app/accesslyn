import { Link, type Href } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { appScreenStyles as styles } from "./AppScreen";

export function WorkspaceLink({ href, label }: { href: Href; label: string }) {
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" style={styles.control}>
        <Text style={styles.link}>{label}</Text>
      </Pressable>
    </Link>
  );
}

export function FutureControl({ label }: { label: string }) {
  return (
    <View style={styles.control}>
      <Text style={styles.body}>{label} · Coming later</Text>
    </View>
  );
}
