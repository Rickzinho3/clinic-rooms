import { Redirect, Tabs, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BootScreen } from "../../src/components/BootScreen";
import {
  MaterialSymbol,
  type MaterialSymbolName,
} from "../../src/components/MaterialSymbol";
import { NewBookingModal } from "../../src/components/new-booking-modal";
import { useReducedMotionPreference } from "../../src/hooks/use-reduced-motion";
import { useUnreadChat } from "../../src/hooks/use-unread-chat";
import { useUnreadNotifications } from "../../src/hooks/use-unread-notifications";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import { useAppTheme } from "../../src/lib/theme-provider";
import { isAdminRole } from "../../src/lib/types";

/**
 * Dock flutuante que MORFA (0.11.1): é uma única superfície — a pílula
 * das abas com o botão "+" integrado na ponta. Ao tocar no "+", a
 * própria dock cresce para cima revelando os módulos do app (Nova
 * reserva, Chat e as abas; Administração só para a admin); ao fechar,
 * ela encolhe de volta para a pílula. Não há painel separado subindo
 * acima dela.
 *
 * A técnica é a do morphing-modal do BeUI Native
 * (`src/components/morphing-modal`, instalado a pedido): o conteúdo
 * expandido é medido, a altura da superfície segue com spring
 * (SPRING_MORPH dele) e o conteúdo é recortado (overflow hidden)
 * enquanto aparece. O "+" gira para "×" com o mesmo progresso.
 * O selo de avisos não lidos fica no ícone de Início (avisos na Home, 0.16.0)
 * e o de mensagens não lidas no card do módulo Chat (0.24.0).
 */
const DOCK_HEIGHT = 64;
/** Mesmo spring de morph do morphing-modal do BeUI Native. */
const SPRING_MORPH = {
  stiffness: 420,
  damping: 36,
  mass: 0.7,
  reduceMotion: ReduceMotion.System,
} as const;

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
  /** Abre o modal de Nova reserva em vez de navegar (1.4.0). */
  action?: "nova-reserva";
};

type DockProps = {
  routes: { key: string; name: string }[];
  activeIndex: number;
  emitTabPress: (routeKey: string) => boolean;
  emitTabLongPress: (routeKey: string) => void;
  navigateToTab: (routeKey: string) => void;
  isAdmin: boolean;
  unreadCount: number;
  chatUnreadCount: number;
};

function Dock({
  routes,
  activeIndex,
  emitTabPress,
  emitTabLongPress,
  navigateToTab,
  isAdmin,
  unreadCount,
  chatUnreadCount,
}: DockProps) {
  const [modulesOpen, setModulesOpen] = useState(false);
  const [newBookingOpen, setNewBookingOpen] = useState(false);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, scheme } = useAppTheme();
  const reduceMotion = useReducedMotionPreference();

  // Progresso do morph: 0 = pílula, 1 = dock expandida com os módulos.
  const progress = useSharedValue(0);
  // Altura natural do conteúdo de módulos, medida no layout.
  const modulesHeight = useSharedValue(0);

  useEffect(() => {
    progress.value = reduceMotion
      ? withTiming(modulesOpen ? 1 : 0, { duration: 160 })
      : withSpring(modulesOpen ? 1 : 0, SPRING_MORPH);
  }, [modulesOpen, progress, reduceMotion]);

  const surfaceStyle = useAnimatedStyle(() => ({
    height: DOCK_HEIGHT + progress.value * modulesHeight.value,
    borderRadius: interpolate(progress.value, [0, 1], [32, 28]),
  }));
  const modulesClipStyle = useAnimatedStyle(() => ({
    height: progress.value * modulesHeight.value,
    opacity: interpolate(progress.value, [0, 0.35, 1], [0, 0, 1]),
  }));
  const modulesContentStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * 16 }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));
  // Menu aberto: os atalhos da pílula somem (1.11.0) — eles já
  // aparecem nos módulos; fica só o "+" virado "×" para fechar.
  const pillTabsStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.4, 1], [1, 0, 0]),
  }));
  const plusStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${interpolate(progress.value, [0, 1], [0, 45])}deg` },
    ],
  }));

  const modules: ModuleItem[] = [
    {
      key: "nova-reserva",
      icon: "add",
      label: "Nova reserva",
      detail: "Reservar uma sala",
      action: "nova-reserva",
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
    { key: "trocas", icon: "swap_horiz", label: "Trocas", detail: "Pedidos de troca", tab: "trocas" },
    ...(isAdmin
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
    if (item.action === "nova-reserva") {
      setNewBookingOpen(true);
      return;
    }
    if (item.tab) {
      const route = routes.find((r) => r.name === item.tab);
      if (route && routes[activeIndex]?.key !== route.key) {
        navigateToTab(route.key);
      }
    } else if (item.href) {
      router.push(item.href as never);
    }
  };

  return (
    <>
      {/* Véu atrás da dock expandida; tocar fora morfa de volta. */}
      <Animated.View
        pointerEvents={modulesOpen ? "auto" : "none"}
        style={[
          scrimStyle,
          {
            position: "absolute",
            // left: -16,
            bottom: -Math.max(insets.bottom, 12),
            width: windowWidth,
            height: windowHeight,
            // backgroundColor:
              // scheme === "dark" ? "rgba(0,0,0,0.45)" : "rgba(23,37,31,0.28)",
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fechar módulos"
          onPress={() => setModulesOpen(false)}
          style={{ flex: 1 }}
        />
      </Animated.View>

      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          left: 16,
          right: 16,
          bottom: Math.max(insets.bottom, 12),
        }}
      >
        {/* A própria dock: uma superfície só, que cresce para cima. */}
        <Animated.View
          style={[
            surfaceStyle,
            {
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              overflow: "hidden",
              justifyContent: "flex-end",
            },
          ]}
        >
          {/* Módulos dentro da dock, revelados pelo morph. */}
          <Animated.View
            pointerEvents={modulesOpen ? "auto" : "none"}
            accessibilityElementsHidden={!modulesOpen}
            importantForAccessibility={modulesOpen ? "auto" : "no-hide-descendants"}
            style={[modulesClipStyle, { overflow: "hidden" }]}
          >
            <Animated.View
              onLayout={({ nativeEvent }) => {
                const next = nativeEvent.layout.height;
                if (Math.abs(next - modulesHeight.value) > 1) {
                  modulesHeight.value = next;
                }
              }}
              style={[modulesContentStyle, { padding: 14, paddingBottom: 4 }]}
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
                Ações rápidas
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
                    android_ripple={{ color: "transparent" }}
                    accessibilityRole="button"
                    className="flex flex-row gap-2"
                    accessibilityLabel={
                      item.key === "chat" && chatUnreadCount > 0
                        ? `${item.label}. ${item.detail}. ${chatUnreadCount} ${
                            chatUnreadCount === 1
                              ? "mensagem não lida"
                              : "mensagens não lidas"
                          }`
                        : `${item.label}. ${item.detail}`
                    }
                    onPress={() => openModule(item)}
                    style={({ pressed }) => ({
                      width: "48%",
                      flexGrow: 1,
                      borderRadius: 20,
                      overflow: "hidden",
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
                    {item.key === "chat" && chatUnreadCount > 0 ? (
                      <View
                        style={{
                          position: "absolute",
                          top: 10,
                          right: 10,
                          minWidth: 22,
                          height: 22,
                          paddingHorizontal: 6,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 11,
                          backgroundColor: colors.primary,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: "700",
                            color: colors.onPrimary,
                          }}
                        >
                          {chatUnreadCount > 99 ? "99+" : chatUnreadCount}
                        </Text>
                      </View>
                    ) : null}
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
                    {/* <Text
                      style={{
                        marginTop: 2,
                        fontSize: 12,
                        color: colors.muted,
                      }}
                    >
                      {item.detail}
                    </Text> */}
                  </Pressable>
                ))}
              </View>
            </Animated.View>
          </Animated.View>

          {/* Linha da pílula: abas + botão "+" integrado na ponta. */}
          <View
            style={{
              height: DOCK_HEIGHT,
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 8,
            }}
          >
            <Animated.View
              accessibilityRole="tablist"
              pointerEvents={modulesOpen ? "none" : "auto"}
              accessibilityElementsHidden={modulesOpen}
              importantForAccessibility={
                modulesOpen ? "no-hide-descendants" : "auto"
              }
              style={[
                pillTabsStyle,
                {
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                },
              ]}
            >
              {routes.map((route, index) => {
                const meta = TAB_META[route.name];
                if (!meta) return null;
                const focused = activeIndex === index;
                const showBadge = route.name === "index" && unreadCount > 0;
                return (
                  <Pressable
                    key={route.key}
                    accessibilityRole="tab"
                    accessibilityLabel={
                      showBadge
                        ? `${meta.label}, ${unreadCount} ${
                            unreadCount === 1
                              ? "aviso não lido"
                              : "avisos não lidos"
                          }`
                        : meta.label
                    }
                    accessibilityState={{ selected: focused }}
                    onPress={() => {
                      setModulesOpen(false);
                      const prevented = emitTabPress(route.key);
                      if (!focused && !prevented) {
                        navigateToTab(route.key);
                      }
                    }}
                    onLongPress={() => emitTabLongPress(route.key)}
                    // Sem o ripple padrão do Android: ele é retangular
                    // sobre a área de toque inteira e fazia o fundo do
                    // item ativo parecer quadrado ao navegar (0.12.0).
                    android_ripple={{ color: "transparent" }}
                    style={{
                      flex: 1,
                      height: 48,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 24,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        width: 52,
                        height: 40,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 20,
                        overflow: "hidden",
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
                            backgroundColor: colors.primary,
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
            </Animated.View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                modulesOpen ? "Fechar módulos" : "Abrir módulos do app"
              }
              accessibilityState={{ expanded: modulesOpen }}
              android_ripple={{ color: "transparent" }}
              onPress={() => setModulesOpen((open) => !open)}
              style={({ pressed }) => ({
                width: 52,
                height: 52,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 26,
                overflow: "hidden",
                backgroundColor: colors.primary,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <Animated.View style={plusStyle}>
                <MaterialSymbol name="add" size={30} color={colors.onPrimary} />
              </Animated.View>
            </Pressable>
          </View>
        </Animated.View>
      </View>

      <NewBookingModal
        open={newBookingOpen}
        onClose={() => setNewBookingOpen(false)}
        onCreated={(day) =>
          router.navigate({ pathname: "/agenda", params: { dia: day } })
        }
      />
    </>
  );
}

export default function TabsLayout() {
  const { loading, session, profile } = useAuth();
  const unreadCount = useUnreadNotifications();
  const chatUnreadCount = useUnreadChat();
  const { colors } = useAppTheme();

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
      tabBar={({ state, emitter, navigateToTab }) => (
        <Dock
          routes={state.routes}
          activeIndex={state.index}
          emitTabPress={(routeKey) =>
            emitter.emit({
              type: "tabPress",
              target: routeKey,
              canPreventDefault: true,
            }).defaultPrevented
          }
          emitTabLongPress={(routeKey) =>
            emitter.emit({ type: "tabLongPress", target: routeKey })
          }
          navigateToTab={navigateToTab}
          isAdmin={isAdminRole(profile?.role) && profile?.status === "ativo"}
          unreadCount={unreadCount}
          chatUnreadCount={chatUnreadCount}
        />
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
