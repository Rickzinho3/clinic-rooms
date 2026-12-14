import "../global.css";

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
import { useColorScheme, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { BootScreen } from "../src/components/BootScreen";
import { Toaster } from "../src/components/toast";
import { AuthProvider } from "../src/lib/auth";
import { palette } from "../src/lib/theme";

// NÃO chamar preventAutoHideAsync: no Expo Go a splash pode ficar presa
// cobrindo o app inteiro (tela verde integral) mesmo com o JS rodando
// atrás dela. A splash sai sozinha no primeiro render e quem aparece é a
// BootScreen/login — o boot nunca depende de hideAsync.

/** Tempo máximo esperando a fonte de ícones antes de abrir o app mesmo assim. */
const FONT_TIMEOUT_MS = 4000;

export default function RootLayout() {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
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
        <AuthProvider>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          {ready ? (
            <ThemeProvider value={navigationTheme}>
              <Stack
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
          <Toaster />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
