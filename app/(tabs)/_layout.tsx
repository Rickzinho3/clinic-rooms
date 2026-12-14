import { Redirect, Tabs } from "expo-router";
import { useColorScheme, View, type ColorValue } from "react-native";

import { Loader } from "../../src/components/loader";
import { MaterialSymbol, type MaterialSymbolName } from "../../src/components/MaterialSymbol";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import { palette } from "../../src/lib/theme";

function TabIcon({ name, color, focused }: { name: MaterialSymbolName; color: ColorValue; focused: boolean }) {
  return <MaterialSymbol name={name} size={26} color={color} filled={focused} />;
}

export default function TabsLayout() {
  const { loading, session } = useAuth();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <Loader variant="spinner" size={36} label="Carregando" color={colors.primary} />
      </View>
    );
  }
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
