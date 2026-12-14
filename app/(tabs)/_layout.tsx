import { Redirect, Tabs, useRouter } from "expo-router";
import { Pressable, Text, useColorScheme, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BootScreen } from "../../src/components/BootScreen";
import {
  MaterialSymbol,
  type MaterialSymbolName,
} from "../../src/components/MaterialSymbol";
import { useUnreadNotifications } from "../../src/hooks/use-unread-notifications";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import { palette } from "../../src/lib/theme";

/**
 * Barra inferior flutuante (lapidação 0.8.0), igual à foto de referência:
 * pílula só com ícones (ativo preenchido, com destaque suave) + FAB
 * circular primário com "+" para nova reserva. As 5 abas e os redirects
 * de autenticação/configuração continuam os mesmos; o selo de avisos não
 * lidos segue no ícone de Trocas. As folhas inferiores abrem em modal
 * acima da barra, então nada fica escondido atrás dela.
 */
const TAB_META: Record<string, { icon: MaterialSymbolName; label: string }> = {
  index: { icon: "home", label: "Início" },
  agenda: { icon: "calendar_month", label: "Agenda" },
  salas: { icon: "meeting_room", label: "Salas" },
  trocas: { icon: "swap_horiz", label: "Trocas" },
  perfil: { icon: "settings", label: "Configurações" },
};

export default function TabsLayout() {
  const { loading, session } = useAuth();
  const unreadCount = useUnreadNotifications();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
      }}
      tabBar={({ state, emitter, navigateToTab }) => (
        <View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: 16,
            right: 16,
            bottom: Math.max(insets.bottom, 12),
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
          }}
        >
          <View
            accessibilityRole="tablist"
            style={{
              flex: 1,
              height: 64,
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 8,
              borderRadius: 32,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              shadowColor: colors.foreground,
              shadowOpacity: 0.14,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 6 },
              elevation: 8,
            }}
          >
            {state.routes.map((route, index) => {
              const meta = TAB_META[route.name];
              if (!meta) return null;
              const focused = state.index === index;
              const showBadge = route.name === "trocas" && unreadCount > 0;
              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityLabel={
                    showBadge
                      ? `${meta.label}, ${unreadCount} ${
                          unreadCount === 1 ? "aviso não lido" : "avisos não lidos"
                        }`
                      : meta.label
                  }
                  accessibilityState={{ selected: focused }}
                  onPress={() => {
                    const event = emitter.emit({
                      type: "tabPress",
                      target: route.key,
                      canPreventDefault: true,
                    });
                    if (!focused && !event.defaultPrevented) {
                      navigateToTab(route.key);
                    }
                  }}
                  onLongPress={() =>
                    emitter.emit({ type: "tabLongPress", target: route.key })
                  }
                  style={{
                    flex: 1,
                    height: 48,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <View
                    style={{
                      minWidth: 52,
                      height: 40,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 20,
                      backgroundColor: focused
                        ? colors.primarySoft
                        : "transparent",
                    }}
                  >
                    <MaterialSymbol
                      name={meta.icon}
                      size={26}
                      color={focused ? colors.primary : colors.muted}
                      filled={focused}
                    />
                    {showBadge ? (
                      <View
                        style={{
                          position: "absolute",
                          top: 2,
                          right: 6,
                          minWidth: 18,
                          height: 18,
                          paddingHorizontal: 4,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 9,
                          backgroundColor: colors.accent,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "700",
                            color: colors.onPrimary,
                          }}
                        >
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Nova reserva"
            onPress={() => router.push("/reserva/nova")}
            style={({ pressed }) => ({
              width: 60,
              height: 60,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 30,
              backgroundColor: colors.primary,
              opacity: pressed ? 0.85 : 1,
              shadowColor: colors.foreground,
              shadowOpacity: 0.2,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 6 },
              elevation: 8,
            })}
          >
            <MaterialSymbol name="add" size={30} color={colors.onPrimary} />
          </Pressable>
        </View>
      )}
    >
      <Tabs.Screen name="index" options={{ title: "Início" }} />
      <Tabs.Screen name="agenda" options={{ title: "Agenda" }} />
      <Tabs.Screen name="salas" options={{ title: "Salas" }} />
      <Tabs.Screen name="trocas" options={{ title: "Trocas" }} />
      {/* A rota continua perfil.tsx para não quebrar links; a aba virou Configurações. */}
      <Tabs.Screen name="perfil" options={{ title: "Configurações" }} />
    </Tabs>
  );
}
