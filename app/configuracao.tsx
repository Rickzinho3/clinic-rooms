import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Logo } from "../src/components/Logo";
import { APP_NAME } from "../src/lib/config";
import { useAppTheme } from "../src/lib/theme-provider";

/**
 * Só aparece se nem o .env nem o fallback de src/lib/config.ts tiverem
 * URL/chave do Supabase. Explica o que falta em vez de quebrar.
 */
export default function Configuracao() {
  const { colors } = useAppTheme();
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerClassName="flex-grow px-6 pb-10 pt-[116px]">
        <View className="items-center">
          <Logo size={88} color={colors.foreground} />
          <Text className="mt-4 text-2xl font-bold text-foreground">{APP_NAME}</Text>
          <Text className="mt-1 text-sm text-muted">Falta configurar o Supabase</Text>
        </View>
        <View className="mt-8 rounded-[28px] border border-border bg-surface p-5">
          <Text className="text-base font-semibold text-foreground">
            O que fazer
          </Text>
          <Text className="mt-3 text-sm leading-6 text-muted">
            1. Copie o arquivo .env.example para .env{"\n"}
            2. Preencha EXPO_PUBLIC_SUPABASE_URL e
            EXPO_PUBLIC_SUPABASE_ANON_KEY com os valores do projeto Supabase
            (Settings → API; use a chave publishable/anon, nunca a secreta)
            {"\n"}
            3. Reinicie o Expo (npx expo start){"\n\n"}
            Passo a passo completo em docs/backend.md.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
