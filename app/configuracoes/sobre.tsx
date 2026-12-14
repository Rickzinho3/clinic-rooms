import { Redirect, useRouter } from "expo-router";
import { Text, View } from "react-native";

import { BootScreen } from "../../src/components/BootScreen";
import { GroupedRow, GroupedSection } from "../../src/components/grouped";
import { Icon, Logo } from "../../src/components/Logo";
import { Image } from "react-native-svg";
import { Screen } from "../../src/components/Screen";
import { useAuth } from "../../src/lib/auth";
import {
  APP_NAME,
  APP_TAGLINE,
  APP_VERSION,
  CLINIC_TIME_ZONE,
  isSupabaseConfigured,
} from "../../src/lib/config";

/** Configurações → Sobre: só o real — nome, versão e fuso da clínica. */
export default function Sobre() {
  const router = useRouter();
  const { loading, session } = useAuth();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    <Screen
      title="Sobre"
      subtitle="O Entre Salas desta clínica."
      onBack={() => router.back()}
    >
      <View className="items-center rounded-[28px] border border-border bg-surface px-6 py-8">
        {/* <Logo size={72} /> */}
        <Image href={'/logo-white.svg'} />
        <Text className="mt-4 text-xl font-bold text-foreground">{APP_NAME}</Text>
        <Text className="mt-1 text-center text-sm text-muted">{APP_TAGLINE}</Text>
      </View>

      <GroupedSection label="Aplicativo">
        <GroupedRow icon="info" label="Versão" value={APP_VERSION} />
        <GroupedRow
          icon="schedule"
          label="Fuso da clínica"
          value={CLINIC_TIME_ZONE}
        />
      </GroupedSection>

      <Text className="px-1 text-center text-xs leading-5 text-muted">
        Todos os horários do app seguem o fuso da clínica, mesmo se o
        aparelho estiver em outro fuso.
      </Text>
    </Screen>
  );
}
