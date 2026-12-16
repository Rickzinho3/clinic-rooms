import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { BookingForm } from "../../src/components/booking-form";
import { NewBookingModal } from "../../src/components/new-booking-modal";
import { View } from "react-native";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { Screen } from "../../src/components/Screen";
import { useAuth } from "../../src/lib/auth";
import { fetchBooking, traduzErroReserva } from "../../src/lib/booking-mutations";
import { isSupabaseConfigured } from "../../src/lib/config";
import { useAppTheme } from "../../src/lib/theme-provider";
import { isAdminRole, type Booking } from "../../src/lib/types";

/**
 * Editar reserva (fase 4). As guardas aqui são de interface (mensagem
 * honesta); quem manda é a RLS/trigger no banco.
 * Reserva passada ou já começada não é editável: o histórico não muda.
 */
export default function EditarReserva() {
  const { loading, session, profile } = useAuth();
  const router = useRouter();
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [newBookingOpen, setNewBookingOpen] = useState(false);
  const loadingBooking = !booking && loadedForId !== id;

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
  if (loading || (session && loadingBooking)) {
    // Fundo do tema na transição, nunca a BootScreen branca.
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }
  if (!session) return <Redirect href="/(auth)/login" />;

  const blocked: { title: string; description: string } | null = (() => {
    if (loadError) return { title: "Reserva não encontrada", description: loadError };
    if (!booking || !profile) return null;
    if (booking.status !== "confirmada") {
      return {
        title: "Reserva já cancelada",
        description:
          "O horário está livre. Crie uma nova reserva se precisar.",
      };
    }
    if (booking.professional_id !== profile.id && !isAdminRole(profile.role)) {
      return {
        title: "Reserva de outra profissional",
        description:
          "Só a dona (ou a administração) pode editá-la.",
      };
    }
    if (new Date(booking.starts_at).getTime() <= nowMs) {
      return {
        title: "Reserva já começou ou passou",
        description:
          "Passada ou em andamento não se edita — o histórico fica.",
      };
    }
    return null;
  })();

  if (blocked || !booking || !profile) {
    return (
      <Screen
        title="Editar reserva"
        subtitle="Ajuste e deslize para salvar."
        onBack={() => router.back()}
      >
        <EmptyState
          icon="event_busy"
          title={blocked?.title ?? "Carregando a reserva…"}
          description={blocked?.description ?? "Um instante."}
        />
        {booking?.status === "cancelada" ? (
          <Button size="lg" className="w-full" onPress={() => setNewBookingOpen(true)}>
            Criar nova reserva
          </Button>
        ) : null}
        <Button variant="outline" size="lg" className="w-full" onPress={() => router.back()}>
          Voltar
        </Button>
        <NewBookingModal
          open={newBookingOpen}
          onClose={() => setNewBookingOpen(false)}
          onCreated={(day) =>
            router.navigate({ pathname: "/agenda", params: { dia: day } })
          }
        />
      </Screen>
    );
  }

  return <BookingForm booking={booking} />;
}
