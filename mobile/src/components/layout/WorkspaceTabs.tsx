import { Tabs } from "expo-router";
import { Text } from "react-native";
import { LoadingScreen } from "@/components/auth/AuthUI";
import { useAuth } from "@/contexts/AuthContext";
import { palette } from "@/constants/accesslyn";

const community = [
  { name: "home", label: "Home", icon: "⌂" },
  { name: "map", label: "Map", icon: "◇" },
  { name: "facilities", label: "Facilities", icon: "+" },
  { name: "reports", label: "Reports", icon: "≡" },
  { name: "profile", label: "Profile", icon: "○" },
];

const administration = [
  { name: "dashboard", label: "Overview", icon: "⌂" },
  { name: "review-reports", label: "Reviews", icon: "≡" },
  { name: "manage-facilities", label: "Facilities", icon: "+" },
  { name: "admin-profile", label: "Profile", icon: "○" },
];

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
        tabBarStyle: {minHeight:76, paddingTop:2, backgroundColor: palette.white, borderTopColor: palette.border},
      }}
    >
      {tabs.map(({ name, label, icon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: label,
            tabBarAccessibilityLabel: label,
            tabBarIcon: ({ color }) => <Text aria-hidden accessibilityElementsHidden importantForAccessibility="no" style={{ color, fontSize: 22 }}>{icon}</Text>,
          }}
        />
      ))}
    </Tabs>
  );
}
