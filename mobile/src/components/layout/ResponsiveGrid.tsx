import { Children, useState, type PropsWithChildren } from "react";
import { StyleSheet, Text, View } from "react-native";
import { palette } from "@/constants/accesslyn";

/** Use the actual card width, including split-screen and large-font layouts. */
export function ResponsiveGrid({ children, minItemWidth = 220, maxColumns = 2 }: PropsWithChildren<{ minItemWidth?: number; maxColumns?: number }>) {
  const [width, setWidth] = useState(0);
  const items = Children.toArray(children);
  const columns = Math.min(maxColumns, Math.max(1, Math.floor((width + 12) / (minItemWidth + 12))));
  return <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={s.grid}>
    {items.map((child, index) => <View key={(child as { key?: string }).key ?? index} style={{
      width: width ? (items.length % columns === 1 && index === items.length - 1 ? width : (width - 12 * (columns - 1)) / columns) : "100%",
      minWidth: 0,
    }}>{child}</View>)}
  </View>;
}

export function StatGrid({ items }: { items: readonly (readonly [string, number | string])[] }) {
  return <ResponsiveGrid minItemWidth={120} maxColumns={5}>
    {items.map(([label, value]) => <View key={label} style={s.stat}>
      <Text style={s.value}>{value}</Text><Text style={s.label}>{label}</Text>
    </View>)}
  </ResponsiveGrid>;
}
const s = StyleSheet.create({
  grid: { width: "100%", flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "stretch" },
  stat: { flexGrow: 1, minHeight: 98, borderRadius: 16, padding: 16, gap: 6, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#E2DDF9", backgroundColor: "#F7F5FF" },
  value: { fontSize: 28, lineHeight: 34, fontWeight: "700", color: palette.tealDark, textAlign: "center" },
  label: { fontSize: 14, lineHeight: 21, color: palette.muted, textAlign: "center" },
});
