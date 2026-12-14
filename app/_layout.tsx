import "../global.css";

import {
  MaterialSymbolsRounded_400Regular,
} from "@expo-google-fonts/material-symbols-rounded/400Regular";
import {
  MaterialSymbolsRounded_400Regular_Filled,
} from "@expo-google-fonts/material-symbols-rounded/400Regular_Filled";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { useColorScheme, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { BootScreen } from "../src/components/BootScreen";
import { Toaster } from "../src/components/toast";
import { AuthProvider } from "../src/lib/auth";
import { palette } from "../src/lib/theme";

// Segura a splash nativa só até o primeiro render de verdade (BootScreen ou
// app). Se qualquer coisa aqui falhar, o catch garante que a splash não fica
// presa na tela — era o sintoma da "tela verde integral" no Expo Go.
SplashScreen.preventAutoHideAsync().catch(() => {});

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

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready]);

  // Mesmo enquanto a fonte carrega, a splash sai e quem aparece é a
  // BootScreen (areia/escuro, com logo e spinner).
  useEffect(() => {
    const timer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          {ready ? (
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
              }}
            />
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
