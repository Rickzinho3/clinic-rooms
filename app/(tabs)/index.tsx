import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, useColorScheme, View } from "react-native";

import {
  BookingRow,
  ErrorCard,
  NoRoomsState,
  SkeletonCards,
} from "../../src/components/agenda-ui";
import { BookingDetailSheet } from "../../src/components/booking-detail-sheet";
import { Button } from "../../src/components/button";
import { Logo } from "../../src/components/Logo";
import { MaterialSymbol, type MaterialSymbolName } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { useAgendaData } from "../../src/hooks/use-agenda-data";
import type { BookingDetailed } from "../../src/lib/agenda-data";
import { bookingsOnDay, roomStatusNow } from "../../src/lib/availability";
import { useAuth } from "../../src/lib/auth";
import { APP_TAGLINE } from "../../src/lib/config";
import { addDays, dayRangeUtc, todayKey } from "../../src/lib/dates";
import { palette } from "../../src/lib/theme";

/** Início (fases 3–4): ocupação de agora, próximas reservas e nova reserva. */
export default function Dashboard() {
  const { profile, session } = useAuth();
  const router = useRouter();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const [selectedBooking, setSelectedBooking] =
    useState<BookingDetailed | null>(null);

  const today = todayKey();
  const tomorrow = addDays(today, 1);
  // Sem useMemo: o hook compara o intervalo pelas strings ISO.
  const range = dayRangeUtc(today, addDays(today, 2));
  const { data, loading, refreshing, error, refresh, retry } = useAgendaData(
    range.start,
    range.end,
  );

  const nome = profile?.display_name ?? session?.user.email ?? "";

  const now = new Date();
  const statuses = data
    ? data.rooms.map((room) =>
        roomStatusNow(room.id, data.bookings, data.blocks, now),
      )
    : [];
  const livres = statuses.filter((s) => s.kind === "livre").length;
  const ocupadas = statuses.filter((s) => s.kind === "ocupada").length;
  const bloqueadas = statuses.filter((s) => s.kind === "bloqueada").length;

  const upcomingToday = data
    ? bookingsOnDay(data.bookings, today).filter(
        (b) => new Date(b.ends_at).getTime() > now.getTime(),
      )
    : [];
  const upcomingTomorrow = data ? bookingsOnDay(data.bookings, tomorrow) : [];

  return (
    <Screen
      title={nome ? `Olá, ${nome.split(" ")[0]}` : "Olá"}
      subtitle={APP_TAGLINE}
      refreshing={refreshing}
      onRefresh={() => void refresh()}
    >
      <View className="flex-row items-center gap-4 rounded-3xl bg-surface p-5">
        <Logo size={52} />
        <View className="flex-1">
          <Text className="text-base font-semibold text-foreground">
            Agenda compartilhada no ar
          </Text>
          <Text className="mt-0.5 text-sm leading-5 text-muted">
            Veja a ocupação das salas em tempo real e reserve sem conflito.
          </Text>
        </View>
      </View>

      <Button size="lg" onPress={() => router.push("/reserva/nova")}>
        Nova reserva
      </Button>

      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : !data || data.rooms.length === 0 ? (
        <NoRoomsState />
      ) : (
        <>
          <View>
            <Text className="mb-2 px-1 text-sm font-semibold text-foreground">
              Salas agora
            </Text>
            <View className="flex-row gap-3">
              <StatusCount
                icon="door_open"
                value={livres}
                label={livres === 1 ? "livre agora" : "livres agora"}
                color={colors.primary}
              />
              <StatusCount
                icon="event_busy"
                value={ocupadas}
                label={ocupadas === 1 ? "ocupada agora" : "ocupadas agora"}
                color={colors.accentStrong}
              />
              <StatusCount
                icon="block"
                value={bloqueadas}
                label={bloqueadas === 1 ? "bloqueada" : "bloqueadas"}
                color={colors.muted}
              />
            </View>
          </View>

          <UpcomingSection
            title="Próximas reservas de hoje"
            bookings={upcomingToday.slice(0, 5)}
            emptyText="Nenhuma reserva restante hoje."
            onBookingPress={setSelectedBooking}
          />
          <UpcomingSection
            title="Amanhã"
            bookings={upcomingTomorrow.slice(0, 5)}
            emptyText="Nenhuma reserva amanhã por enquanto."
            onBookingPress={setSelectedBooking}
          />
        </>
      )}

      <View className="flex-row gap-3">
        <Shortcut
          icon="calendar_month"
          title="Ver agenda"
          description="Dia e semana, com filtros"
          onPress={() => router.push("/agenda")}
        />
        <Shortcut
          icon="meeting_room"
          title="Ver salas"
          description="Disponibilidade de cada sala"
          onPress={() => router.push("/salas")}
        />
      </View>

      <BookingDetailSheet
        booking={selectedBooking}
        onClose={() => setSelectedBooking(null)}
        onChanged={() => void refresh()}
      />
    </Screen>
  );
}

function StatusCount({
  icon,
  value,
  label,
  color,
}: {
  icon: MaterialSymbolName;
  value: number;
  label: string;
  color: string;
}) {
  return (
    <View className="flex-1 items-center rounded-3xl bg-surface px-2 py-4">
      <MaterialSymbol name={icon} size={24} color={color} />
      <Text className="mt-1.5 text-2xl font-bold text-foreground">{value}</Text>
      <Text className="mt-0.5 text-center text-xs text-muted">{label}</Text>
    </View>
  );
}

function UpcomingSection({
  title,
  bookings,
  emptyText,
  onBookingPress,
}: {
  title: string;
  bookings: BookingDetailed[];
  emptyText: string;
  onBookingPress: (booking: BookingDetailed) => void;
}) {
  return (
    <View>
      <Text className="mb-2 px-1 text-sm font-semibold text-foreground">
        {title}
      </Text>
      {bookings.length === 0 ? (
        <View className="rounded-3xl bg-surface px-5 py-4">
          <Text className="text-sm text-muted">{emptyText}</Text>
        </View>
      ) : (
        <View className="gap-2">
          {bookings.map((booking) => (
            <BookingRow
              key={booking.id}
              booking={booking}
              onPress={() => onBookingPress(booking)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function Shortcut({
  icon,
  title,
  description,
  onPress,
}: {
  icon: MaterialSymbolName;
  title: string;
  description: string;
  onPress: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      className="flex-1 rounded-3xl bg-surface p-4 active:opacity-70"
    >
      <MaterialSymbol name={icon} size={26} color={colors.primary} />
      <Text className="mt-2 text-base font-semibold text-foreground">{title}</Text>
      <Text className="mt-0.5 text-xs leading-4 text-muted">{description}</Text>
    </Pressable>
  );
}
