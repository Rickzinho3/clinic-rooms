import { Redirect, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BookingForm } from "../../src/components/booking-form";
import { BootScreen } from "../../src/components/BootScreen";
import { Button } from "../../src/components/button";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import type { DayKey } from "../../src/lib/dates";

/** Nova reserva (fase 4). Aceita ?dia=YYYY-MM-DD e ?sala=<id> da agenda. */
export default function NovaReserva() {
  const { loading, session, profile, profileError, refreshProfile } = useAuth();
  const params = useLocalSearchParams<{ dia?: string; sala?: string }>();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;
  if (!profile) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
        <View className="flex-1 justify-center px-5">
          <Text className="text-center text-base font-semibold text-foreground">
            {profileError
              ? "Não foi possível carregar seu perfil."
              : "Carregando seu perfil…"}
          </Text>
          {profileError ? (
            <>
              <Text className="mt-2 text-center text-sm leading-5 text-muted">
                Sem o perfil não dá para reservar em seu nome. Tente de novo
                ou fale com a administração.
              </Text>
              <View className="mt-4">
                <Button size="lg" onPress={() => void refreshProfile()}>
                  Tentar de novo
                </Button>
              </View>
            </>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  const dia =
    params.dia && /^\d{4}-\d{2}-\d{2}$/.test(params.dia)
      ? (params.dia as DayKey)
      : undefined;
  return <BookingForm initialDay={dia} initialRoomId={params.sala} />;
}
