import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BookingForm } from "../../src/components/booking-form";
import { BootScreen } from "../../src/components/BootScreen";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { useAuth } from "../../src/lib/auth";
import { fetchBooking, traduzErroReserva } from "../../src/lib/booking-mutations";
import { isSupabaseConfigured } from "../../src/lib/config";
import type { Booking } from "../../src/lib/types";

/**
 * Editar reserva (fase 4). As guardas aqui são de interface (mensagem
 * honesta); quem manda é a RLS/trigger no banco.
 * Reserva passada ou já começada não é editável: o histórico não muda.
 */
export default function EditarReserva() {
  const { loading, session, profile } = useAuth();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const loadingBooking = loadedForId !== id;

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!session || !id) return;
    let mounted = true;
    fetchBooking(id)
      .then((found) => {
        if (!mounted) return;
        setBooking(found);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (mounted) setLoadError(traduzErroReserva(err));
      })
      .finally(() => {
        if (mounted) setLoadedForId(id);
      });
    return () => {
      mounted = false;
    };
  }, [session, id]);

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading || (session && loadingBooking)) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  const blocked: { title: string; description: string } | null = (() => {
    if (loadError) return { title: "Reserva não encontrada", description: loadError };
    if (!booking || !profile) return null;
    if (booking.status !== "confirmada") {
      return {
        title: "Reserva já cancelada",
        description:
          "Esta reserva foi cancelada e o horário está livre. Para reservar de novo, crie uma nova reserva.",
      };
    }
    if (booking.professional_id !== profile.id && profile.role !== "admin") {
      return {
        title: "Reserva de outra profissional",
        description:
          "Você pode ver a agenda de todas, mas só a dona da reserva (ou a administração) pode editá-la.",
      };
    }
    if (new Date(booking.starts_at).getTime() <= nowMs) {
      return {
        title: "Reserva já começou ou passou",
        description:
          "Reservas passadas ou em andamento não são editadas, para o histórico da agenda não mudar.",
      };
    }
    return null;
  })();

  if (blocked || !booking || !profile) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
        <View className="flex-1 justify-center gap-4 px-5">
          <EmptyState
            icon="event_busy"
            title={blocked?.title ?? "Carregando a reserva…"}
            description={
              blocked?.description ?? "Um instante, buscando os dados da reserva."
            }
          />
          <Button variant="outline" size="lg" onPress={() => router.back()}>
            Voltar
          </Button>
          {booking?.status === "cancelada" ? (
            <Button size="lg" onPress={() => router.replace("/reserva/nova")}>
              Criar nova reserva
            </Button>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return <BookingForm booking={booking} />;
}
