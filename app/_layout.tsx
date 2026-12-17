import "../global.css";
// Tarefa headless de resposta pela notificação: precisa ser
// definida no carregamento do bundle, antes de qualquer tela.
import "../src/lib/push-reply-task";

import {
  MaterialSymbolsRounded_400Regular,
} from "@expo-google-fonts/material-symbols-rounded/400Regular";
import {
  MaterialSymbolsRounded_400Regular_Filled,
} from "@expo-google-fonts/material-symbols-rounded/400Regular_Filled";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { AppUpdateModal } from "../src/components/AppUpdateModal";
import { BootScreen } from "../src/components/BootScreen";
import { PushNotifications } from "../src/components/PushNotifications";
import { Toaster } from "../src/components/toast";
import { AuthProvider } from "../src/lib/auth";
import { AppThemeProvider, useAppTheme } from "../src/lib/theme-provider";

// NÃO chamar preventAutoHideAsync: no Expo Go a splash pode ficar presa
// cobrindo o app inteiro (tela verde integral) mesmo com o JS rodando
// atrás dela. A splash sai sozinha no primeiro render e quem aparece é a
// BootScreen/login — o boot nunca depende de hideAsync.

/** Tempo máximo esperando a fonte de ícones antes de abrir o app mesmo assim. */
const FONT_TIMEOUT_MS = 4000;

/**
 * Toasts abaixo da barra de status: sem o inset, a pílula nasce colada
 * no topo e sobrepõe relógio/bateria. O Toaster soma 8 de margem; aqui
 * entram o inset real do aparelho + 4, totalizando insets.top + 12.
 */
function ToastsComSafeArea() {
  const insets = useSafeAreaInsets();
  return (
    <Toaster topInset={insets.top + 4} bottomInset={insets.bottom + 4} />
  );
}

function RootContent() {
  const { colors, scheme } = useAppTheme();
  const [fontsLoaded, fontError] = useFonts({
    MaterialSymbolsRounded_400Regular,
    MaterialSymbolsRounded_400Regular_Filled,
  });
  const [fontTimedOut, setFontTimedOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setFontTimedOut(true), FONT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // Fonte carregada, com erro ou demorando demais: em qualquer caso o app
  // abre. Sem a fonte, os ícones aparecem como texto — feio, mas utilizável
  // e diagnosticável, em vez de uma tela travada para sempre.
  const ready = fontsLoaded || Boolean(fontError) || fontTimedOut;

  // Tema da navegação na cor do app: sem isso o fundo padrão (branco)
  // aparece como flash durante as transições, principalmente no escuro.
  const baseTheme = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.foreground,
      border: colors.border,
      notification: colors.accent,
    },
  };

  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <SafeAreaProvider>
        {/* Progresso nativo do teclado (1.19.0): a folha do clip do
            chat acompanha a animação do sistema quadro a quadro. */}
        <KeyboardProvider>
        <AuthProvider>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          {ready ? (
            <ThemeProvider value={navigationTheme}>
              <Stack
                // A tela que está saindo sai inteira: quem segura o
                // conteúdo do perfil até o fim da animação de fechar é
                // o snapshot em app/perfil/[id].tsx (1.10.1). As props
                // detachInactiveScreens/activityEnabled eram do stack
                // JS e nunca valeram neste Stack nativo — removidas na
                // 1.15.3 pro typecheck (check.yaml) passar.
                screenOptions={{
                  headerShown: false,
                  // Transição de página em todo o app: desliza da direita
                  // ao ir e volta pelo mesmo caminho (gesto incluído).
                  animation: "slide_from_right",
                  animationDuration: 280,
                  gestureEnabled: true,
                  contentStyle: { backgroundColor: colors.background },
                }}
              />
            </ThemeProvider>
          ) : (
            <View style={{ flex: 1, backgroundColor: colors.background }}>
              <BootScreen />
            </View>
          )}
          {ready ? <AppUpdateModal /> : null}
          {ready ? <PushNotifications /> : null}
          <ToastsComSafeArea />
        </AuthProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <RootContent />
    </AppThemeProvider>
  );
}
