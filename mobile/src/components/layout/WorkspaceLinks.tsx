import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, type Href } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { palette } from "@/constants/accesslyn";
import { appScreenStyles as styles } from "./AppScreen";

export function WorkspaceLink({ href, label }: { href: Href; label: string }) {
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" style={({hovered,pressed})=>[styles.control,{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:16,minHeight:52,borderRadius:14,paddingVertical:12,backgroundColor:hovered?palette.mint:palette.white, borderColor:hovered?palette.teal:palette.border,opacity:pressed?0.75:1}]}>
        <Text style={[styles.link,{flex:1,fontSize:14,lineHeight:21}]}>{label}</Text><Ionicons name="chevron-forward" size={19} color={palette.teal} />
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
