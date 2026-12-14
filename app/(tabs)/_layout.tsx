import { Redirect, Tabs, useRouter } from "expo-router";
import { useState } from "react";
import {
  Pressable,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
} from "react-native-reanimated";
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
 * Barra inferior flutuante (lapidação 0.8.0) + módulos (0.11.0): pílula
 * só com ícones (ativo preenchido, com destaque suave) + botão "+".
 * O "+" não abre mais direto a nova reserva: ele expande a dock para
 * cima, de forma suave, mostrando os módulos do app (Nova reserva,
 * Chat e as abas; Administração só para a admin). Tocar fora ou no "+"
 * de novo fecha. O selo de avisos não lidos segue no ícone de Trocas.
 */
const TAB_META: Record<string, { icon: MaterialSymbolName; label: string }> = {
  index: { icon: "home", label: "Início" },
  agenda: { icon: "calendar_month", label: "Agenda" },
  salas: { icon: "meeting_room", label: "Salas" },
  trocas: { icon: "swap_horiz", label: "Trocas" },
  perfil: { icon: "settings", label: "Configurações" },
};

type ModuleItem = {
  key: string;
  icon: MaterialSymbolName;
  label: string;
  detail: string;
  /** Rota da aba (troca sem empilhar) ou caminho para empilhar. */
  tab?: string;
  href?: string;
};

export default function TabsLayout() {
  const { loading, session, profile } = useAuth();
  const [modulesOpen, setModulesOpen] = useState(false);
  const unreadCount = useUnreadNotifications();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Transição suave entre abas (desliza na direção da aba) com o
        // fundo sempre na cor do tema — sem flash branco.
        animation: "shift",
        transitionSpec: {
          animation: "timing",
          config: { duration: 260 },
        },
        sceneStyle: { backgroundColor: colors.background },
      }}
      tabBar={({ state, emitter, navigateToTab }) => {
        const modules: ModuleItem[] = [
          {
            key: "nova-reserva",
            icon: "event_note",
            label: "Nova reserva",
            detail: "Reservar uma sala",
            href: "/reserva/nova",
          },
          {
            key: "chat",
            icon: "forum",
            label: "Chat",
            detail: "Conversar com a equipe",
            href: "/chat",
          },
          { key: "index", icon: "home", label: "Início", detail: "Resumo do dia", tab: "index" },
          { key: "agenda", icon: "calendar_month", label: "Agenda", detail: "Semana e mês", tab: "agenda" },
          { key: "salas", icon: "meeting_room", label: "Salas", detail: "Salas e disponibilidade", tab: "salas" },
          { key: "trocas", icon: "swap_horiz", label: "Trocas", detail: "Pedidos e avisos", tab: "trocas" },
          ...(profile?.role === "admin" && profile?.status === "ativo"
            ? [
                {
                  key: "admin",
                  icon: "admin_panel_settings" as MaterialSymbolName,
                  label: "Administração",
                  detail: "Salas, modalidades e equipe",
                  href: "/admin",
                },
              ]
            : []),
          { key: "perfil", icon: "settings", label: "Configurações", detail: "Conta e clínica", tab: "perfil" },
        ];
        const openModule = (item: ModuleItem) => {
          setModulesOpen(false);
          if (item.tab) {
            const route = state.routes.find((r) => r.name === item.tab);
            if (route && state.routes[state.index]?.key !== route.key) {
              navigateToTab(route.key);
            }
          } else if (item.href) {
            router.push(item.href as never);
          }
        };
        return (
        <>
          {modulesOpen ? (
            <Animated.View
              entering={FadeIn.duration(180)}
              exiting={FadeOut.duration(160)}
              style={{
                position: "absolute",
                left: -16,
                bottom: -Math.max(insets.bottom, 12),
                width: windowWidth,
                height: windowHeight,
                backgroundColor:
                  scheme === "dark"
                    ? "rgba(0,0,0,0.45)"
                    : "rgba(28,42,38,0.28)",
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fechar módulos"
                onPress={() => setModulesOpen(false)}
                style={{ flex: 1 }}
              />
            </Animated.View>
          ) : null}
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              left: 16,
              right: 16,
              bottom: Math.max(insets.bottom, 12),
            }}
          >
            {modulesOpen ? (
              <Animated.View
                entering={FadeInDown.duration(240)}
                exiting={FadeOutDown.duration(180)}
                style={{
                  marginBottom: 12,
                  borderRadius: 28,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  padding: 14,
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "700",
                    color: colors.muted,
                    marginHorizontal: 6,
                    marginBottom: 10,
                  }}
                >
                  Módulos
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 10,
                  }}
                >
                  {modules.map((item) => (
                    <Pressable
                      key={item.key}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.label}. ${item.detail}`}
                      onPress={() => openModule(item)}
                      style={({ pressed }) => ({
                        width: "48%",
                        flexGrow: 1,
                        borderRadius: 20,
                        borderWidth: 1,
                        borderColor: colors.border,
                        backgroundColor: colors.background,
                        padding: 14,
                        opacity: pressed ? 0.75 : 1,
                      })}
                    >
                      <View
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 20,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: colors.primarySoft,
                        }}
                      >
                        <MaterialSymbol
                          name={item.icon}
                          size={22}
                          color={colors.primary}
                          filled
                        />
                      </View>
                      <Text
                        style={{
                          marginTop: 10,
                          fontSize: 15,
                          fontWeight: "700",
                          color: colors.foreground,
                        }}
                      >
                        {item.label}
                      </Text>
                      <Text
                        style={{
                          marginTop: 2,
                          fontSize: 12,
                          color: colors.muted,
                        }}
                      >
                        {item.detail}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </Animated.View>
            ) : null}
            <View
              style={{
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
            accessibilityLabel={
              modulesOpen ? "Fechar módulos" : "Abrir módulos do app"
            }
            accessibilityState={{ expanded: modulesOpen }}
            onPress={() => setModulesOpen((open) => !open)}
            style={({ pressed }) => ({
              width: 60,
              height: 60,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 30,
              backgroundColor: colors.primary,
              opacity: pressed ? 0.85 : 1,
              transform: [{ rotate: modulesOpen ? "45deg" : "0deg" }],
            })}
          >
            <MaterialSymbol name="add" size={30} color={colors.onPrimary} />
          </Pressable>
            </View>
          </View>
        </>
        );
      }}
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
