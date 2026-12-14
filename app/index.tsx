import { Redirect } from "expo-router";
import { useColorScheme, View } from "react-native";

import { Loader } from "../src/components/loader";
import { useAuth } from "../src/lib/auth";
import { isSupabaseConfigured } from "../src/lib/config";
import { palette } from "../src/lib/theme";

/** Porta de entrada: decide entre configuração, login e área logada. */
export default function Index() {
  const { loading, session } = useAuth();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <Loader
          variant="spinner"
          size={36}
          label="Carregando"
          color={palette[scheme].primary}
        />
      </View>
    );
  }
  return <Redirect href={session ? "/(tabs)" : "/(auth)/login"} />;
}
