import { Redirect, useLocalSearchParams, useRouter } from "expo-router";

import { BookingForm } from "../../src/components/booking-form";
import { BootScreen } from "../../src/components/BootScreen";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { Screen } from "../../src/components/Screen";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import type { DayKey } from "../../src/lib/dates";

/** Nova reserva (fase 4). Aceita ?dia=YYYY-MM-DD e ?sala=<id> da agenda. */
export default function NovaReserva() {
  const router = useRouter();
  const { loading, session, profile, profileError, refreshProfile } = useAuth();
  const params = useLocalSearchParams<{ dia?: string; sala?: string }>();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;
  if (!profile) {
    return (
      <Screen
        title="Nova reserva"
        subtitle="Modalidade, sala, dia e horário."
        onBack={() => router.back()}
      >
        <EmptyState
          icon="badge"
          title={profileError ? "Perfil não carregado" : "Carregando seu perfil…"}
          description={
            profileError
              ? "Sem o perfil não dá para reservar em seu nome."
              : "Um instante."
          }
        />
        {profileError ? (
          <Button size="lg" className="w-full" onPress={() => void refreshProfile()}>
            Tentar de novo
          </Button>
        ) : null}
      </Screen>
    );
  }

  const dia =
    params.dia && /^\d{4}-\d{2}-\d{2}$/.test(params.dia)
      ? (params.dia as DayKey)
      : undefined;
  return <BookingForm initialDay={dia} initialRoomId={params.sala} />;
}
