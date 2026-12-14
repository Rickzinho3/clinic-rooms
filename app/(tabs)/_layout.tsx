import { Redirect, Tabs } from "expo-router";
import { useColorScheme, type ColorValue } from "react-native";

import { BootScreen } from "../../src/components/BootScreen";
import { MaterialSymbol, type MaterialSymbolName } from "../../src/components/MaterialSymbol";
import { useUnreadNotifications } from "../../src/hooks/use-unread-notifications";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import { palette } from "../../src/lib/theme";

function TabIcon({ name, color, focused }: { name: MaterialSymbolName; color: ColorValue; focused: boolean }) {
  return <MaterialSymbol name={name} size={26} color={color} filled={focused} />;
}

export default function TabsLayout() {
  const { loading, session } = useAuth();
  const unreadCount = useUnreadNotifications();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Início",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="home" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="agenda"
        options={{
          title: "Agenda",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="calendar_month" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="salas"
        options={{
          title: "Salas",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="meeting_room" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="trocas"
        options={{
          title: "Trocas",
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.accent,
            color: colors.onPrimary,
          },
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="swap_horiz" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="perfil"
        options={{
          title: "Perfil",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="person" color={color} focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
