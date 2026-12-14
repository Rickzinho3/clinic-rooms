import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Text, useColorScheme, View } from "react-native";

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
import { GroupedCard, GroupedRow, SectionLabel } from "../../src/components/grouped";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { useAgendaData } from "../../src/hooks/use-agenda-data";
import { useAuth } from "../../src/lib/auth";
import type { RoomWithTypes } from "../../src/lib/agenda-data";
import {
  blocksOnDay,
  bookingsOnDay,
  roomStatusNow,
  type RoomNowStatus,
} from "../../src/lib/availability";
import { addDays, dayRangeUtc, todayKey } from "../../src/lib/dates";
import { palette } from "../../src/lib/theme";

/** Salas: lista real com disponibilidade de agora, detalhe do dia e atalho de administração. */
export default function Salas() {
  const router = useRouter();
  const { profile } = useAuth();
  const isAdmin = isAdminProfile(profile);
  const [selectedRoom, setSelectedRoom] = useState<RoomWithTypes | null>(null);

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
      title="Salas"
      subtitle="Quem atende onde, e o que está livre agora."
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
        <View>
          <SectionLabel>
            {data.rooms.length === 1 ? "1 sala" : `${data.rooms.length} salas`}
          </SectionLabel>
          <GroupedCard>
            {data.rooms.map((room) => {
              const status = roomStatusNow(room.id, data.bookings, data.blocks, now);
              const detail = [
                room.description,
                room.roomTypes.length > 0
                  ? room.roomTypes.map((type) => type.name).join(" · ")
                  : "Sem modalidades ligadas ainda",
                room.capacity
                  ? `Capacidade: ${room.capacity} ${room.capacity === 1 ? "pessoa" : "pessoas"}`
                  : null,
              ]
                .filter(Boolean)
                .join("\n");
              return (
                <GroupedRow
                  key={room.id}
                  leading={
                    <View className="w-6 items-center">
                      <RoomDot color={room.color} />
                    </View>
                  }
                  label={room.name}
                  detail={detail}
                  value={status.label}
                  chevron
                  accessibilityLabel={`${room.name}. ${status.label}. Ver detalhes`}
                  onPress={() => setSelectedRoom(room)}
                />
              );
            })}
          </GroupedCard>
        </View>
      )}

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
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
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
