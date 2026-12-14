import "../global.css";

import {
  MaterialSymbolsRounded_400Regular,
} from "@expo-google-fonts/material-symbols-rounded/400Regular";
import {
  MaterialSymbolsRounded_400Regular_Filled,
} from "@expo-google-fonts/material-symbols-rounded/400Regular_Filled";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { Loader } from "../src/components/loader";
import { Toaster } from "../src/components/toast";
import { AuthProvider } from "../src/lib/auth";
import { palette } from "../src/lib/theme";

export default function RootLayout() {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const [fontsLoaded] = useFonts({
    MaterialSymbolsRounded_400Regular,
    MaterialSymbolsRounded_400Regular_Filled,
  });

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          {fontsLoaded ? (
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
              }}
            />
          ) : (
            <View
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.background,
              }}
            >
              <Loader variant="spinner" size={36} label="Carregando" color={colors.primary} />
            </View>
          )}
          <Toaster />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
