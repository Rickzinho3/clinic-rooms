import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import {
  BookingForm,
  type BookingRenewalInitial,
} from "../../src/components/booking-form";
import { BootScreen } from "../../src/components/BootScreen";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { Screen } from "../../src/components/Screen";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import { addDays, dayKeyOf, type DayKey } from "../../src/lib/dates";
import { supabase } from "../../src/lib/supabase";
import type { SeriesFrequency } from "../../src/lib/types";

/**
 * Nova reserva (fase 4). Aceita ?dia=YYYY-MM-DD e ?sala=<id> da
 * agenda, e ?renovar=<series_id> (1.21.0): abre o formulário
 * pré-preenchido com a série que está acabando — mesma sala,
 * modalidade, horário e frequência, começando na próxima
 * ocorrência depois da última e terminando 49 dias depois
 * (mais 8 semanas). Quem confirma é a profissional, pelo fluxo
 * normal de criação de série (conflitos incluídos).
 */
export default function NovaReserva() {
  const router = useRouter();
  const { loading, session, profile, profileError, refreshProfile } = useAuth();
  const params = useLocalSearchParams<{
    dia?: string;
    sala?: string;
    renovar?: string;
  }>();
  const [renewal, setRenewal] = useState<BookingRenewalInitial | null>(null);
  const [renewalLoaded, setRenewalLoaded] = useState(
    !params.renovar || !supabase,
  );

  useEffect(() => {
    if (!params.renovar || !supabase) return;
    let cancelled = false;
    void (async () => {
      const { data: series } = await supabase
        .from("booking_series")
        .select(
          "room_id, room_type_id, professional_id, frequency, start_time, end_time",
        )
        .eq("id", params.renovar)
        .maybeSingle();
      if (!series) {
        if (!cancelled) setRenewalLoaded(true);
        return;
      }
      const { data: last } = await supabase
        .from("bookings")
        .select("starts_at")
        .eq("series_id", params.renovar)
        .eq("status", "confirmada")
        .order("starts_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled) return;
      const frequency = series.frequency as SeriesFrequency;
      const lastDay = last
        ? dayKeyOf(new Date(last.starts_at))
        : dayKeyOf(new Date());
      const day = addDays(lastDay, frequency === "quinzenal" ? 14 : 7);
      setRenewal({
        roomId: series.room_id,
        roomTypeId: series.room_type_id,
        professionalId: series.professional_id,
        day,
        startMin: timeToMinutes(series.start_time),
        endMin: timeToMinutes(series.end_time),
        frequency,
        endsOn: addDays(day, 49),
      });
      setRenewalLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [params.renovar]);

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading || !renewalLoaded) return <BootScreen />;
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
  return (
    <BookingForm
      initialDay={dia}
      initialRoomId={params.sala}
      renewal={renewal ?? undefined}
    />
  );
}

/** "09:00:00" (time do Postgres) -> minutos do dia. */
function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}
