import type { PropsWithChildren } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

export function GradientPanel({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <LinearGradient colors={["#2D60D2", "#5249E8", "#5825D6"]}
    start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.panel, style]}>
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <View style={styles.arc} />
      <View style={styles.glow} />
    </View>
    {children}
  </LinearGradient>;
}
const styles = StyleSheet.create({
  panel: { overflow: "hidden" },
  arc: { position: "absolute", width: 580, height: 580, borderRadius: 290,
    borderWidth: 90, borderColor: "rgba(255,255,255,0.07)", right: -240, top: -330 },
  glow: { position: "absolute", width: 330, height: 330, borderRadius: 165,
    backgroundColor: "rgba(99,211,255,0.14)", left: -180, bottom: -240 },
});
