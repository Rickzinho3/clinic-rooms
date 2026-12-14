import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text, useColorScheme, View } from "react-native";

import {
  BlockDetailSheet,
  BlockRow,
  BookingRow,
  Chip,
  ErrorCard,
  NoRoomsState,
  RoomDot,
  SkeletonCards,
} from "../../src/components/agenda-ui";
import { BookingDetailSheet } from "../../src/components/booking-detail-sheet";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../src/components/select";
import { useAgendaData } from "../../src/hooks/use-agenda-data";
import type {
  BlockDetailed,
  BookingDetailed,
  RoomWithTypes,
} from "../../src/lib/agenda-data";
import {
  blocksOnDay,
  bookingsOnDay,
  DISPLAY_END_HOUR,
  DISPLAY_START_HOUR,
  freeWindowsForDay,
} from "../../src/lib/availability";
import {
  addDays,
  dayRangeUtc,
  formatDayLong,
  formatDayMonth,
  formatTime,
  formatWeekdayShort,
  startOfWeek,
  todayKey,
  weekDays,
  type DayKey,
} from "../../src/lib/dates";
import { palette } from "../../src/lib/theme";

const ALL = "todas";
type ViewMode = "dia" | "semana";

/**
 * Agenda compartilhada (fases 3–4): consulta, nova reserva e
 * editar/cancelar a partir do detalhe.
 *
 * Desenho pensado para o celular: na visão do dia, cada sala é um cartão com
 * a sua linha do tempo (reservas, bloqueios e janelas livres em ordem de
 * horário) — comparar salas lado a lado numa grade de colunas ficaria
 * ilegível em ~4 salas numa tela estreita. Na visão da semana, um cartão por
 * dia com contagens e as primeiras reservas; tocar abre o dia.
 *
 * Os dados buscados são sempre os da semana do dia selecionado (segunda a
 * domingo), então trocar de dia dentro da semana não refaz a consulta.
 */
export default function Agenda() {
  const router = useRouter();
  const params = useLocalSearchParams<{ dia?: string }>();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];

  const [view, setView] = useState<ViewMode>("dia");
  const [selectedDay, setSelectedDay] = useState<DayKey>(() => todayKey());
  const [roomFilter, setRoomFilter] = useState(ALL);
  const [typeFilter, setTypeFilter] = useState(ALL);
  const [professionalFilter, setProfessionalFilter] = useState(ALL);
  const [selectedBooking, setSelectedBooking] =
    useState<BookingDetailed | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<BlockDetailed | null>(
    null,
  );

  // Volta do formulário de reserva: abre direto no dia da reserva criada.
  // (Ajuste de estado durante o render, padrão do React para prop nova.)
  const [appliedDia, setAppliedDia] = useState<string | undefined>(undefined);
  if (params.dia !== appliedDia) {
    setAppliedDia(params.dia);
    if (params.dia && /^\d{4}-\d{2}-\d{2}$/.test(params.dia)) {
      setSelectedDay(params.dia as DayKey);
      setView("dia");
    }
  }

  const week = useMemo(() => weekDays(selectedDay), [selectedDay]);
  const range = useMemo(
    () => dayRangeUtc(startOfWeek(selectedDay), addDays(startOfWeek(selectedDay), 7)),
    [selectedDay],
  );
  const { data, loading, refreshing, error, refresh, retry } = useAgendaData(
    range.start,
    range.end,
  );

  const filtersActive =
    roomFilter !== ALL || typeFilter !== ALL || professionalFilter !== ALL;

  // Salas visíveis: filtro de sala + compatibilidade com a modalidade.
  const visibleRooms = useMemo<RoomWithTypes[]>(() => {
    if (!data) return [];
    return data.rooms.filter((room) => {
      if (roomFilter !== ALL && room.id !== roomFilter) return false;
      if (
        typeFilter !== ALL &&
        !room.roomTypes.some((t) => t.id === typeFilter)
      )
        return false;
      return true;
    });
  }, [data, roomFilter, typeFilter]);

  // Opções de sala respeitam a modalidade; opções de modalidade respeitam a sala.
  const roomOptions = useMemo(() => {
    if (!data) return [];
    return data.rooms.filter(
      (room) =>
        typeFilter === ALL ||
        room.roomTypes.some((t) => t.id === typeFilter),
    );
  }, [data, typeFilter]);

  const typeOptions = useMemo(() => {
    if (!data) return [];
    if (roomFilter === ALL) return data.roomTypes;
    const room = data.rooms.find((r) => r.id === roomFilter);
    return room ? room.roomTypes : data.roomTypes;
  }, [data, roomFilter]);

  const filteredBookings = useMemo(() => {
    if (!data) return [];
    return data.bookings.filter((b) => {
      if (roomFilter !== ALL && b.room_id !== roomFilter) return false;
      if (typeFilter !== ALL && b.room_type_id !== typeFilter) return false;
      if (professionalFilter !== ALL && b.professional_id !== professionalFilter)
        return false;
      return true;
    });
  }, [data, roomFilter, typeFilter, professionalFilter]);

  const filteredBlocks = useMemo(() => {
    if (!data) return [];
    return data.blocks.filter(
      (b) => roomFilter === ALL || b.room_id === roomFilter,
    );
  }, [data, roomFilter]);

  function clearFilters() {
    setRoomFilter(ALL);
    setTypeFilter(ALL);
    setProfessionalFilter(ALL);
  }

  function movePeriod(amount: number) {
    setSelectedDay((day) => addDays(day, view === "dia" ? amount : amount * 7));
  }

  const today = todayKey();
  const periodLabel =
    view === "dia"
      ? formatDayLong(selectedDay)
      : `${formatDayMonth(week[0])} – ${formatDayMonth(week[6])}`;

  return (
    <Screen
      title="Agenda"
      subtitle="A ocupação de todas as salas, atualizada em tempo real."
      refreshing={refreshing}
      onRefresh={() => void refresh()}
    >
      <Button
        size="lg"
        onPress={() =>
          router.push({
            pathname: "/reserva/nova",
            params: { dia: selectedDay },
          })
        }
      >
        Nova reserva
      </Button>

      {/* Alternância Dia/Semana */}
      <View className="flex-row rounded-full bg-surface-muted p-1">
        {(["dia", "semana"] as ViewMode[]).map((mode) => {
          const active = view === mode;
          return (
            <Pressable
              key={mode}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setView(mode)}
              className={`flex-1 items-center rounded-full py-2 ${active ? "bg-primary" : ""}`}
            >
              <Text
                className={`text-sm font-semibold ${active ? "text-on-primary" : "text-muted"}`}
              >
                {mode === "dia" ? "Dia" : "Semana"}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Navegação do período */}
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={view === "dia" ? "Dia anterior" : "Semana anterior"}
          onPress={() => movePeriod(-1)}
          className="h-10 w-10 items-center justify-center rounded-full bg-surface active:opacity-70"
        >
          <MaterialSymbol name="chevron_left" size={24} color={colors.foreground} />
        </Pressable>
        <View className="flex-1 items-center px-2">
          <Text className="text-center text-base font-semibold capitalize text-foreground">
            {periodLabel}
          </Text>
          {selectedDay !== today || view === "semana" ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSelectedDay(todayKey());
                setView("dia");
              }}
              className="mt-0.5 flex-row items-center gap-1 active:opacity-70"
            >
              <MaterialSymbol name="today" size={14} color={colors.primary} />
              <Text className="text-xs font-semibold text-primary">
                Voltar para hoje
              </Text>
            </Pressable>
          ) : (
            <Text className="mt-0.5 text-xs text-muted">Hoje</Text>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={view === "dia" ? "Próximo dia" : "Próxima semana"}
          onPress={() => movePeriod(1)}
          className="h-10 w-10 items-center justify-center rounded-full bg-surface active:opacity-70"
        >
          <MaterialSymbol name="chevron_right" size={24} color={colors.foreground} />
        </Pressable>
      </View>

      {/* Faixa dos 7 dias da semana */}
      <View className="flex-row gap-1.5">
        {week.map((day) => {
          const selected = day === selectedDay && view === "dia";
          const isToday = day === today;
          const hasBookings =
            data !== null && bookingsOnDay(filteredBookings, day).length > 0;
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityLabel={formatDayLong(day)}
              accessibilityState={{ selected }}
              onPress={() => {
                setSelectedDay(day);
                setView("dia");
              }}
              className={`flex-1 items-center rounded-2xl py-2.5 ${
                selected
                  ? "bg-primary"
                  : isToday
                    ? "border border-primary bg-surface"
                    : "bg-surface"
              } active:opacity-70`}
            >
              <Text
                className={`text-[11px] font-medium capitalize ${selected ? "text-on-primary" : "text-muted"}`}
              >
                {formatWeekdayShort(day)}
              </Text>
              <Text
                className={`mt-0.5 text-base font-bold ${selected ? "text-on-primary" : "text-foreground"}`}
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {Number(day.slice(8, 10))}
              </Text>
              <View
                className={`mt-1 h-1.5 w-1.5 rounded-full ${
                  hasBookings
                    ? selected
                      ? "bg-on-primary"
                      : "bg-primary"
                    : "bg-transparent"
                }`}
              />
            </Pressable>
          );
        })}
      </View>

      {/* Filtros */}
      {data && data.rooms.length > 0 ? (
        <View className="rounded-3xl bg-surface p-4">
          <View className="flex-row items-center gap-2">
            <MaterialSymbol name="filter_alt" size={18} color={colors.primary} />
            <Text className="flex-1 text-sm font-semibold text-foreground">
              Filtros
            </Text>
            {filtersActive ? (
              <Pressable
                accessibilityRole="button"
                onPress={clearFilters}
                className="active:opacity-70"
              >
                <Text className="text-sm font-semibold text-primary">
                  Limpar tudo
                </Text>
              </Pressable>
            ) : null}
          </View>
          <View className="mt-3 flex-row gap-3">
            <View className="flex-1">
              <Text className="mb-1.5 text-xs font-medium text-muted">Sala</Text>
              <Select
                value={roomFilter}
                onValueChange={(value) => {
                  setRoomFilter(value);
                  // Modalidade incompatível com a sala sai do filtro.
                  if (value !== ALL && typeFilter !== ALL) {
                    const room = data.rooms.find((r) => r.id === value);
                    if (room && !room.roomTypes.some((t) => t.id === typeFilter)) {
                      setTypeFilter(ALL);
                    }
                  }
                }}
              >
                <SelectTrigger accessibilityLabel="Filtrar por sala" className="rounded-2xl">
                  <SelectValue placeholder="Todas as salas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todas as salas</SelectItem>
                  {roomOptions.map((room) => (
                    <SelectItem key={room.id} value={room.id}>
                      {room.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </View>
            <View className="flex-1">
              <Text className="mb-1.5 text-xs font-medium text-muted">
                Modalidade
              </Text>
              <Select
                value={typeFilter}
                onValueChange={(value) => {
                  setTypeFilter(value);
                  // Sala incompatível com a modalidade sai do filtro.
                  if (value !== ALL && roomFilter !== ALL) {
                    const room = data.rooms.find((r) => r.id === roomFilter);
                    if (room && !room.roomTypes.some((t) => t.id === value)) {
                      setRoomFilter(ALL);
                    }
                  }
                }}
              >
                <SelectTrigger
                  accessibilityLabel="Filtrar por modalidade"
                  className="rounded-2xl"
                >
                  <SelectValue placeholder="Todas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todas</SelectItem>
                  {typeOptions.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      {type.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </View>
          </View>
          <View className="mt-3">
            <Text className="mb-1.5 text-xs font-medium text-muted">
              Profissional
            </Text>
            <Select
              value={professionalFilter}
              onValueChange={setProfessionalFilter}
            >
              <SelectTrigger
                accessibilityLabel="Filtrar por profissional"
                className="rounded-2xl"
              >
                <SelectValue placeholder="Todas as profissionais" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as profissionais</SelectItem>
                {data.professionals.map((professional) => (
                  <SelectItem key={professional.id} value={professional.id}>
                    {professional.display_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </View>
          {filtersActive ? (
            <Text className="mt-3 text-xs leading-5 text-muted">
              Filtro ativo. As janelas livres continuam considerando todas as
              reservas da sala, para não mostrar como livre um horário ocupado
              por outra pessoa.
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Conteúdo */}
      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : !data || data.rooms.length === 0 ? (
        <NoRoomsState />
      ) : view === "dia" ? (
        <DayView
          day={selectedDay}
          rooms={visibleRooms}
          allBookings={data.bookings}
          allBlocks={data.blocks}
          bookings={filteredBookings}
          blocks={filteredBlocks}
          filtersActive={filtersActive}
          onClearFilters={clearFilters}
          onBookingPress={setSelectedBooking}
          onBlockPress={setSelectedBlock}
        />
      ) : (
        <WeekView
          week={week}
          bookings={filteredBookings}
          blocks={filteredBlocks}
          filtersActive={filtersActive}
          onDayPress={(day) => {
            setSelectedDay(day);
            setView("dia");
          }}
          onBookingPress={setSelectedBooking}
        />
      )}

      <BookingDetailSheet
        booking={selectedBooking}
        onClose={() => setSelectedBooking(null)}
        onChanged={() => void refresh()}
      />
      <BlockDetailSheet
        block={selectedBlock}
        onClose={() => setSelectedBlock(null)}
      />
    </Screen>
  );
}

function DayView({
  day,
  rooms,
  allBookings,
  allBlocks,
  bookings,
  blocks,
  filtersActive,
  onClearFilters,
  onBookingPress,
  onBlockPress,
}: {
  day: DayKey;
  rooms: RoomWithTypes[];
  allBookings: BookingDetailed[];
  allBlocks: BlockDetailed[];
  bookings: BookingDetailed[];
  blocks: BlockDetailed[];
  filtersActive: boolean;
  onClearFilters: () => void;
  onBookingPress: (booking: BookingDetailed) => void;
  onBlockPress: (block: BlockDetailed) => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const dayBookings = bookingsOnDay(bookings, day);
  const dayBlocks = blocksOnDay(blocks, day);

  if (rooms.length === 0) {
    return (
      <View className="gap-3">
        <EmptyState
          icon="filter_alt"
          title="Nenhuma sala com esses filtros"
          description="Nenhuma sala atende à combinação escolhida. Ajuste os filtros ou limpe tudo para ver a agenda completa."
        />
        <Button variant="outline" size="lg" onPress={onClearFilters}>
          Limpar filtros
        </Button>
      </View>
    );
  }

  return (
    <View className="gap-4">
      {dayBookings.length === 0 && dayBlocks.length === 0 ? (
        <EmptyState
          icon="event_available"
          title={
            filtersActive
              ? "Nenhuma reserva com esses filtros neste dia"
              : "Nenhuma reserva neste dia"
          }
          description={
            filtersActive
              ? "Tente outro dia ou limpe os filtros. Abaixo, as janelas livres de cada sala."
              : "Todas as salas estão livres. Abaixo, as janelas livres de cada uma."
          }
        />
      ) : null}

      <Text className="px-1 text-xs leading-5 text-muted">
        Janelas livres desenhadas entre {String(DISPLAY_START_HOUR).padStart(2, "0")}
        :00 e {String(DISPLAY_END_HOUR).padStart(2, "0")}:00 só para exibição —
        o horário é livre, sem expediente. Reservas fora dessa faixa aparecem
        normalmente.
      </Text>

      {rooms.map((room) => {
        const roomBookings = dayBookings.filter((b) => b.room_id === room.id);
        const roomBlocks = dayBlocks.filter((b) => b.room_id === room.id);
        const free = freeWindowsForDay(room.id, day, allBookings, allBlocks);
        type Entry =
          | { kind: "booking"; at: number; booking: BookingDetailed }
          | { kind: "block"; at: number; block: BlockDetailed }
          | { kind: "free"; at: number; startsAt: Date; endsAt: Date };
        const entries: Entry[] = [
          ...roomBookings.map(
            (booking): Entry => ({
              kind: "booking",
              at: new Date(booking.starts_at).getTime(),
              booking,
            }),
          ),
          ...roomBlocks.map(
            (block): Entry => ({
              kind: "block",
              at: new Date(block.starts_at).getTime(),
              block,
            }),
          ),
          ...free.map(
            (window): Entry => ({
              kind: "free",
              at: window.startsAt.getTime(),
              startsAt: window.startsAt,
              endsAt: window.endsAt,
            }),
          ),
        ].sort((a, b) => a.at - b.at);

        return (
          <View key={room.id} className="rounded-3xl bg-surface p-4">
            <View className="flex-row items-center gap-2.5">
              <RoomDot color={room.color} />
              <Text className="flex-1 text-base font-bold text-foreground">
                {room.name}
              </Text>
              <Text className="text-xs text-muted">
                {roomBookings.length === 0
                  ? "sem reservas"
                  : roomBookings.length === 1
                    ? "1 reserva"
                    : `${roomBookings.length} reservas`}
              </Text>
            </View>
            {room.roomTypes.length > 0 ? (
              <View className="mt-2.5 flex-row flex-wrap gap-1.5">
                {room.roomTypes.map((type) => (
                  <Chip key={type.id} label={type.name} />
                ))}
              </View>
            ) : null}
            <View className="mt-3 gap-2">
              {entries.map((entry, index) => {
                if (entry.kind === "booking") {
                  return (
                    <BookingRow
                      key={entry.booking.id}
                      booking={entry.booking}
                      showRoom={false}
                      onPress={() => onBookingPress(entry.booking)}
                    />
                  );
                }
                if (entry.kind === "block") {
                  return (
                    <BlockRow
                      key={entry.block.id}
                      block={entry.block}
                      showRoom={false}
                      onPress={() => onBlockPress(entry.block)}
                    />
                  );
                }
                return (
                  <View
                    key={`free-${index}`}
                    className="flex-row items-center gap-3 rounded-2xl bg-primary-soft px-4 py-2.5"
                  >
                    <MaterialSymbol
                      name="event_available"
                      size={18}
                      color={colors.primary}
                    />
                    <Text
                      className="text-sm font-medium text-foreground"
                      style={{ fontVariant: ["tabular-nums"] }}
                    >
                      Livre {formatTime(entry.startsAt)}–{formatTime(entry.endsAt)}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function WeekView({
  week,
  bookings,
  blocks,
  filtersActive,
  onDayPress,
  onBookingPress,
}: {
  week: DayKey[];
  bookings: BookingDetailed[];
  blocks: BlockDetailed[];
  filtersActive: boolean;
  onDayPress: (day: DayKey) => void;
  onBookingPress: (booking: BookingDetailed) => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const today = todayKey();
  const weekBookings = week.flatMap((day) => bookingsOnDay(bookings, day));

  return (
    <View className="gap-3">
      {weekBookings.length === 0 ? (
        <EmptyState
          icon="calendar_month"
          title={
            filtersActive
              ? "Nenhuma reserva com esses filtros nesta semana"
              : "Nenhuma reserva nesta semana"
          }
          description="Toque num dia para ver as janelas livres de cada sala."
        />
      ) : null}
      {week.map((day) => {
        const dayBookings = bookingsOnDay(bookings, day);
        const dayBlocks = blocksOnDay(blocks, day);
        const occupiedRooms = new Set(dayBookings.map((b) => b.room_id)).size;
        const isToday = day === today;
        return (
          <View
            key={day}
            className={`rounded-3xl bg-surface p-4 ${isToday ? "border border-primary" : ""}`}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Abrir ${formatDayLong(day)}`}
              onPress={() => onDayPress(day)}
              className="flex-row items-center gap-2 active:opacity-70"
            >
              <View className="flex-1">
                <Text className="text-base font-bold capitalize text-foreground">
                  {formatDayLong(day)}
                  {isToday ? " · hoje" : ""}
                </Text>
                <Text className="mt-0.5 text-xs text-muted">
                  {dayBookings.length === 0
                    ? "Sem reservas"
                    : `${dayBookings.length} ${dayBookings.length === 1 ? "reserva" : "reservas"} · ${occupiedRooms} ${occupiedRooms === 1 ? "sala ocupada" : "salas ocupadas"}`}
                  {dayBlocks.length > 0
                    ? ` · ${dayBlocks.length} ${dayBlocks.length === 1 ? "bloqueio" : "bloqueios"}`
                    : ""}
                </Text>
              </View>
              <MaterialSymbol name="chevron_right" size={22} color={colors.muted} />
            </Pressable>
            {dayBookings.length > 0 ? (
              <View className="mt-3 gap-2">
                {dayBookings.slice(0, 3).map((booking) => (
                  <BookingRow
                    key={booking.id}
                    booking={booking}
                    onPress={() => onBookingPress(booking)}
                  />
                ))}
                {dayBookings.length > 3 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onDayPress(day)}
                    className="active:opacity-70"
                  >
                    <Text className="px-1 text-sm font-semibold text-primary">
                      +{dayBookings.length - 3} neste dia — ver todas
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
