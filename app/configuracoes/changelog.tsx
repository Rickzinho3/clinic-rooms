import { Redirect, useRouter } from "expo-router";
import { Text, View } from "react-native";

import { BootScreen } from "../../src/components/BootScreen";
import { Screen } from "../../src/components/Screen";
import { useAuth } from "../../src/lib/auth";
import { CHANGELOG } from "../../src/lib/changelog";
import { APP_VERSION, isSupabaseConfigured } from "../../src/lib/config";

/**
 * Configurações → Changelog: novidades por versão, da fonte única
 * em src/lib/changelog.ts (mesma premissa do Orbit). A versão
 * instalada ganha o selo "Você está nesta".
 */
export default function Changelog() {
  const router = useRouter();
  const { loading, session } = useAuth();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    <Screen title="Changelog" onBack={() => router.back()}>
      {CHANGELOG.map((entry) => (
        <View
          key={entry.version}
          className="rounded-[28px] border border-border bg-surface px-5 py-4"
        >
          <View className="flex-row items-center gap-2">
            <Text className="text-base font-bold text-foreground">
              Versão {entry.version}
            </Text>
            {entry.version === APP_VERSION ? (
              <View className="rounded-full bg-primary-soft px-2.5 py-0.5">
                <Text className="text-xs font-semibold text-primary">
                  Você está nesta
                </Text>
              </View>
            ) : null}
          </View>
          {entry.date ? (
            <Text className="mt-0.5 text-xs text-muted">
              {formatDate(entry.date)}
            </Text>
          ) : null}
          <View className="mt-3 gap-2">
            {entry.items.map((item) => (
              <View key={item} className="flex-row gap-2">
                <Text className="text-sm leading-5 text-primary">•</Text>
                <Text className="flex-1 text-sm leading-5 text-foreground">
                  {item}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </Screen>
  );
}

/** "2026-12-15" → "15 de dezembro de 2026", sem depender de fuso. */
function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const months = [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ];
  if (!year || !month || !day || !months[month - 1]) return iso;
  return `${day} de ${months[month - 1]} de ${year}`;
}
