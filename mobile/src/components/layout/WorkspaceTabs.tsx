import { Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LoadingScreen } from "@/components/auth/AuthUI";
import { useAuth } from "@/contexts/AuthContext";
import { palette } from "@/constants/accesslyn";

const community = [
  { name: "home", label: "Home", icon: "home-outline" },
  { name: "map", label: "Map", icon: "map-outline" },
  { name: "facilities", label: "Facilities", icon: "business-outline" },
  { name: "reports", label: "Reports", icon: "documents-outline" },
  { name: "profile", label: "Profile", icon: "person-outline" },
] as const;

const administration = [
  { name: "dashboard", label: "Overview", icon: "home-outline" },
  { name: "review-reports", label: "Reviews", icon: "documents-outline" },
  { name: "manage-facilities", label: "Facilities", icon: "business-outline" },
  { name: "admin-profile", label: "Profile", icon: "person-outline" },
] as const;

export function WorkspaceTabs({ admin = false }: { admin?: boolean }) {
  const { loading } = useAuth();
  if (loading) return <LoadingScreen />;

  const tabs = admin ? administration : community;
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarLabelPosition: "below-icon",
        tabBarActiveTintColor: palette.tealDark,
        tabBarInactiveTintColor: palette.muted,
        tabBarActiveBackgroundColor: palette.mint,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700", marginTop:3 },
        tabBarItemStyle: {minHeight:56, marginHorizontal:4, marginVertical:6, borderRadius:14},
        tabBarStyle: {minHeight:76, paddingTop:2, backgroundColor: palette.white, borderTopColor: palette.border, boxShadow:"0 -4px 24px rgba(44,54,114,0.06)"},
      }}
    >
      {tabs.map(({ name, label, icon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: label,
            tabBarAccessibilityLabel: label,
            tabBarIcon: ({ color }) => <Ionicons name={icon} color={typeof color === "string" ? color : palette.muted} size={23} />,
          }}
        />
      ))}
    </Tabs>
  );
}
