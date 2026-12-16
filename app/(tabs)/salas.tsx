import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import {
  BlockRow,
  BookingRow,
  Chip,
  ErrorCard,
  NoRoomsState,
  RoomDot,
  SkeletonCards,
} from "../../src/components/agenda-ui";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
} from "../../src/components/bottom-sheet";
import { isAdminProfile } from "../../src/components/admin/admin-ui";
import { Button } from "../../src/components/button";
import { GroupedCard, SectionLabel } from "../../src/components/grouped";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { NewBookingModal } from "../../src/components/new-booking-modal";
import { Screen } from "../../src/components/Screen";
import { useAgendaData } from "../../src/hooks/use-agenda-data";
import { useAuth } from "../../src/lib/auth";
import type { RoomWithTypes } from "../../src/lib/agenda-data";
import {
  blocksOnDay,
  bookingsOnDay,
  freeWindowsForDay,
  roomStatusNow,
  type RoomNowStatus,
} from "../../src/lib/availability";
import {
  addDays,
  dayRangeUtc,
  formatTime,
  todayKey,
} from "../../src/lib/dates";
import { useAppTheme } from "../../src/lib/theme-provider";

/** Salas: lista real com disponibilidade de agora, detalhe do dia e atalho de administração. */
export default function Salas() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const isAdmin = isAdminProfile(profile);
  const [selectedRoom, setSelectedRoom] = useState<RoomWithTypes | null>(null);
  const [bookingRoomId, setBookingRoomId] = useState<string | null>(null);

  const today = todayKey();
  const range = useMemo(() => dayRangeUtc(today, addDays(today, 1)), [today]);
  const { data, loading, refreshing, error, refresh, retry } = useAgendaData(
    range.start,
    range.end,
  );

  const now = new Date();
  // Mantém o detalhe aberto em sincronia com dados novos (Realtime).
  const detailRoom =
    selectedRoom && data
      ? (data.rooms.find((r) => r.id === selectedRoom.id) ?? selectedRoom)
      : selectedRoom;
  const detailBookings =
    detailRoom && data
      ? bookingsOnDay(data.bookings, today).filter(
          (b) => b.room_id === detailRoom.id,
        )
      : [];
  const detailBlocks =
    detailRoom && data
      ? blocksOnDay(data.blocks, today).filter((b) => b.room_id === detailRoom.id)
      : [];

  return (
    <Screen
      dockClearance
      title="Salas"
      refreshing={refreshing}
      onRefresh={() => void refresh()}
    >
      {isAdmin ? (
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onPress={() => router.push("/admin/salas")}
        >
          Gerenciar salas
        </Button>
      ) : null}
      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : !data || data.rooms.length === 0 ? (
        <>
          <NoRoomsState />
          {isAdmin ? (
            <Button
              size="lg"
              className="w-full"
              onPress={() => router.push("/admin/salas")}
            >
              Cadastrar ou reativar sala
            </Button>
          ) : null}
        </>
      ) : (
        <View className="gap-4">
          <SectionLabel>
            {data.rooms.length === 1 ? "1 sala" : `${data.rooms.length} salas`}
          </SectionLabel>
          {data.rooms.map((room) => {
            const status = roomStatusNow(room.id, data.bookings, data.blocks, now);
            const todayBookings = bookingsOnDay(data.bookings, today).filter(
              (b) => b.room_id === room.id,
            );
            const next = todayBookings
              .filter((b) => new Date(b.ends_at).getTime() > now.getTime())
              .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
            const free = freeWindowsForDay(room.id, today, data.bookings, data.blocks);
            const color =
              room.color && /^#[0-9a-fA-F]{6}$/.test(room.color)
                ? room.color
                : undefined;
            return (
              <View
                key={room.id}
                className="overflow-hidden rounded-[28px] border border-border bg-surface"
              >
                {/* Faixa na cor da sala + ícone, nome e situação agora. */}
                <View
                  className="flex-row items-center gap-3 px-5 pb-4 pt-5"
                  style={color ? { backgroundColor: `${color}22` } : undefined}
                >
                  <View
                    className="h-12 w-12 items-center justify-center rounded-2xl"
                    style={{
                      backgroundColor: color ?? undefined,
                    }}
                  >
                    <View className={color ? "" : "rounded-2xl bg-primary-soft p-3"}>
                      <MaterialSymbol
                        name="meeting_room"
                        size={24}
                        color={color ? "#FFFFFF" : colors.primary}
                        filled
                      />
                    </View>
                  </View>
                  <View className="flex-1">
                    <Text className="text-lg font-bold text-foreground">
                      {room.name}
                    </Text>
                    {room.description ? (
                      <Text className="mt-0.5 text-sm leading-5 text-muted">
                        {room.description}
                      </Text>
                    ) : null}
                  </View>
                  <RoomDot color={room.color} />
                </View>

                <View className="px-5 pb-5">
                  <StatusPill status={status} />

                  <View className="mt-4">
                    <SectionLabel>Modalidades</SectionLabel>
                    {room.roomTypes.length > 0 ? (
                      <View className="mt-2 flex-row flex-wrap gap-1.5">
                        {room.roomTypes.map((type) => (
                          <Chip key={type.id} label={type.name} />
                        ))}
                      </View>
                    ) : (
                      <Text className="mt-2 text-sm text-muted">
                        Sem modalidades ligadas ainda.
                      </Text>
                    )}
                  </View>

                  <View className="mt-4 flex-row flex-wrap gap-x-5 gap-y-2">
                    {room.capacity ? (
                      <Text className="text-sm text-muted">
                        Capacidade:{" "}
                        <Text className="font-semibold text-foreground">
                          {room.capacity}{" "}
                          {room.capacity === 1 ? "pessoa" : "pessoas"}
                        </Text>
                      </Text>
                    ) : null}
                    <Text className="text-sm text-muted">
                      Hoje:{" "}
                      <Text className="font-semibold text-foreground">
                        {todayBookings.length === 0
                          ? "nenhuma reserva"
                          : todayBookings.length === 1
                            ? "1 reserva"
                            : `${todayBookings.length} reservas`}
                      </Text>
                    </Text>
                  </View>

                  <Text
                    className="mt-3 text-sm leading-5 text-muted"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {next
                      ? `Próxima: ${next.professionalName}, ${formatTime(next.starts_at)}–${formatTime(next.ends_at)}. `
                      : ""}
                    {free.length === 0
                      ? "Sem janela livre hoje na faixa de exibição."
                      : `Livre hoje: ${free
                          .slice(0, 3)
                          .map(
                            (w) =>
                              `${formatTime(w.startsAt)}–${formatTime(w.endsAt)}`,
                          )
                          .join(" · ")}${free.length > 3 ? " …" : ""}`}
                  </Text>

                  <View className="mt-4 flex-row gap-2.5">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Reservar a sala ${room.name}`}
                      onPress={() => setBookingRoomId(room.id)}
                      className="flex-1 items-center rounded-2xl bg-primary px-4 py-3 active:opacity-80"
                    >
                      <Text className="text-sm font-bold text-on-primary">
                        Reservar
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${room.name}. ${status.label}. Ver detalhes de hoje`}
                      onPress={() => setSelectedRoom(room)}
                      className="flex-1 items-center rounded-2xl border border-border bg-background px-4 py-3 active:opacity-70"
                    >
                      <Text className="text-sm font-bold text-foreground">
                        Detalhes de hoje
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      )}

      <NewBookingModal
        open={bookingRoomId !== null}
        initialRoomId={bookingRoomId ?? undefined}
        onClose={() => setBookingRoomId(null)}
        onCreated={(day) =>
          router.navigate({ pathname: "/agenda", params: { dia: day } })
        }
      />
      <BottomSheet
        open={detailRoom !== null}
        onClose={() => setSelectedRoom(null)}
        accessibilityLabel="Detalhes da sala"
        labels={{ close: "Fechar", handle: "Alça da folha" }}
      >
        {detailRoom ? (
          <>
            <BottomSheetHeader
              title={detailRoom.name}
              description={detailRoom.description ?? undefined}
            />
            <BottomSheetScrollView contentContainerClassName="px-5 pb-10">
              {data ? (
                <StatusPill
                  status={roomStatusNow(
                    detailRoom.id,
                    data.bookings,
                    data.blocks,
                    now,
                  )}
                />
              ) : null}
              <View className="mt-5">
                <SectionLabel>Modalidades atendidas</SectionLabel>
              </View>
              {detailRoom.roomTypes.length > 0 ? (
                <View className="mt-2 flex-row flex-wrap gap-1.5">
                  {detailRoom.roomTypes.map((type) => (
                    <Chip key={type.id} label={type.name} />
                  ))}
                </View>
              ) : (
                <Text className="mt-2 text-sm text-muted">
                  Nenhuma modalidade ligada ainda.
                </Text>
              )}

              <View className="mt-5">
                <SectionLabel>Reservas de hoje</SectionLabel>
              </View>
              {detailBookings.length === 0 ? (
                <Text className="mt-2 text-sm text-muted">
                  Nenhuma reserva hoje nesta sala.
                </Text>
              ) : (
                <GroupedCard>
                  {detailBookings.map((booking) => (
                    <BookingRow key={booking.id} booking={booking} showRoom={false} grouped />
                  ))}
                </GroupedCard>
              )}

              {detailBlocks.length > 0 ? (
                <>
                  <View className="mt-5">
                    <SectionLabel>Bloqueios de hoje</SectionLabel>
                  </View>
                  <GroupedCard>
                    {detailBlocks.map((block) => (
                      <BlockRow key={block.id} block={block} showRoom={false} grouped />
                    ))}
                  </GroupedCard>
                </>
              ) : null}
            </BottomSheetScrollView>
          </>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

function StatusPill({ status }: { status: RoomNowStatus }) {
  const { colors } = useAppTheme();
  const icon =
    status.kind === "livre"
      ? "door_open"
      : status.kind === "ocupada"
        ? "event_busy"
        : "block";
  const color =
    status.kind === "livre"
      ? colors.primary
      : status.kind === "ocupada"
        ? colors.accentStrong
        : colors.muted;
  return (
    <View
      className={`mt-3 flex-row items-center gap-2 self-start rounded-full px-3 py-1.5 ${
        status.kind === "livre" ? "bg-primary-soft" : "bg-surface-muted"
      }`}
    >
      <MaterialSymbol name={icon} size={16} color={color} />
      <Text className="text-xs font-semibold text-foreground">{status.label}</Text>
    </View>
  );
}
