import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  FadeOutLeft,
  FadeOutRight,
} from "react-native-reanimated";

import {
  BlockDetailSheet,
  ErrorCard,
  NoRoomsState,
  SkeletonCards,
} from "../../src/components/agenda-ui";
import { BookingDetailSheet } from "../../src/components/booking-detail-sheet";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { NewBookingModal } from "../../src/components/new-booking-modal";
import { ProfileAvatar } from "../../src/components/ProfileAvatar";
import { Screen } from "../../src/components/Screen";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../src/components/select";
import { useAgendaData } from "../../src/hooks/use-agenda-data";
import { useReducedMotionPreference } from "../../src/hooks/use-reduced-motion";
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
  formatTime,
  formatTimeRange,
  formatWeekdayLong,
  formatWeekdayShort,
  minutesOfDay,
  parseDayKey,
  startOfWeek,
  todayKey,
  weekDays,
  type DayKey,
} from "../../src/lib/dates";
import { type ThemeColors } from "../../src/lib/theme";
import { useAppTheme } from "../../src/lib/theme-provider";
import { Divider } from "../../src/components/divider/Divider";

const ALL = "todas";
type ViewMode = "mes" | "semana";

const MONTH_SHORT = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
] as const;

/**
 * Agenda compartilhada — desenho da foto de referência do Henrique:
 *
 * - Modo "mes" (tela esquerda da foto): calendário mensal no topo com
 *   setas de mês, dia selecionado em círculo preto e pontinhos com as
 *   cores das salas nos dias com reserva; abaixo, "Reservas do dia"
 *   com a lista do dia (ícone circular, categoria, título, horário) e
 *   o botão "+" de nova reserva.
 * - Modo "semana" (tela direita da foto): voltar circular para o mês,
 *   "Esta semana" + data, faixa da semana com o dia selecionado em
 *   quadrado arredondado preto sublinhado e linha do tempo por horas
 *   com cards pastel na cor da sala.
 *
 * Os dados buscados cobrem a grade do mês inteiro (semanas completas,
 * segunda a domingo), então os pontinhos do mês e a semana estão
 * sempre na mesma consulta; Realtime continua valendo. Filtros e
 * janelas livres ficam atrás do chevron de "Reservas do dia" /
 * "Linha do dia" — nada foi removido, só saiu da frente para a tela
 * ficar igual à foto.
 */
export default function Agenda() {
  const router = useRouter();
  const params = useLocalSearchParams<{ dia?: string }>();
  const { colors } = useAppTheme();

  // Padrão (0.11.0): abre na semana; o mês fica a um toque na data.
  const [view, setView] = useState<ViewMode>("semana");
  // Direção da última navegação, para a transição deslizar do lado certo:
  // avançar (próxima semana/mês, mês→semana) entra da direita; voltar, da esquerda.
  const [direction, setDirection] = useState<1 | -1>(1);
  const reducedMotion = useReducedMotionPreference();

  function changeView(next: ViewMode) {
    setDirection(next === "semana" ? 1 : -1);
    setView(next);
  }
  function movePeriod(amount: 1 | -1) {
    setDirection(amount);
    setSelectedDay((day) =>
      view === "mes" ? addMonths(day, amount) : addDays(day, amount * 7),
    );
  }
  const [selectedDay, setSelectedDay] = useState<DayKey>(() => todayKey());
  const [showFilters, setShowFilters] = useState(false);
  const [roomFilter, setRoomFilter] = useState(ALL);
  const [typeFilter, setTypeFilter] = useState(ALL);
  const [professionalFilter, setProfessionalFilter] = useState(ALL);
  const [selectedBooking, setSelectedBooking] =
    useState<BookingDetailed | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<BlockDetailed | null>(
    null,
  );

  // Volta do formulário de reserva: abre direto no dia da reserva criada,
  // na linha do tempo da semana. (Ajuste de estado durante o render,
  // padrão do React para prop nova.)
  const [appliedDia, setAppliedDia] = useState<string | undefined>(undefined);
  if (params.dia !== appliedDia) {
    setAppliedDia(params.dia);
    if (params.dia && /^\d{4}-\d{2}-\d{2}$/.test(params.dia)) {
      setSelectedDay(params.dia as DayKey);
      setDirection(1);
      setView("semana");
    }
  }

  const week = useMemo(() => weekDays(selectedDay), [selectedDay]);
  const grid = useMemo(() => monthGrid(selectedDay), [selectedDay]);
  const range = useMemo(
    () => dayRangeUtc(grid[0], addDays(grid[grid.length - 1], 1)),
    [grid],
  );
  const { data, loading, refreshing, error, refresh, retry } = useAgendaData(
    range.start,
    range.end,
  );

  const filtersActive =
    roomFilter !== ALL || typeFilter !== ALL || professionalFilter !== ALL;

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

  const [newBookingOpen, setNewBookingOpen] = useState(false);
  function newBooking() {
    setNewBookingOpen(true);
  }

  const today = todayKey();
  const dayBookings = bookingsOnDay(filteredBookings, selectedDay).sort(
    (a, b) => a.starts_at.localeCompare(b.starts_at),
  );
  const dayBlocks = blocksOnDay(filteredBlocks, selectedDay).sort((a, b) =>
    a.starts_at.localeCompare(b.starts_at),
  );

  const filtersPanel =
    showFilters && data && data.rooms.length > 0 ? (
      <View className="rounded-[28px] border border-border bg-surface p-4">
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

        <Text className="mt-5 text-sm font-semibold text-foreground">
          Janelas livres neste dia
        </Text>
        <Text className="mt-0.5 text-xs leading-5 text-muted">
          Entre {String(DISPLAY_START_HOUR).padStart(2, "0")}:00 e{" "}
          {String(DISPLAY_END_HOUR).padStart(2, "0")}:00, só para exibição —
          o horário é livre.
          {filtersActive
            ? " Consideram todas as reservas da sala, mesmo com filtro."
            : ""}
        </Text>
        <View className="mt-3 gap-2.5">
          {visibleRooms.map((room) => {
            const free = freeWindowsForDay(
              room.id,
              selectedDay,
              data.bookings,
              data.blocks,
            );
            return (
              <View key={room.id} className="flex-row items-start gap-2.5">
                <View
                  className="mt-1.5 h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: roomColor(room.color, colors) }}
                />
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-foreground">
                    {room.name}
                  </Text>
                  <Text
                    className="mt-0.5 text-xs leading-5 text-muted"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {free.length === 0
                      ? "Sem janela livre nesta faixa."
                      : free
                          .map(
                            (w) =>
                              `${formatTime(w.startsAt)}–${formatTime(w.endsAt)}`,
                          )
                          .join("  ·  ")}
                  </Text>
                </View>
              </View>
            );
          })}
          {visibleRooms.length === 0 ? (
            <Text className="text-xs text-muted">
              Nenhuma sala com esses filtros.
            </Text>
          ) : null}
        </View>
      </View>
    ) : null;

  const content =
    loading && !data ? (
      <SkeletonCards />
    ) : error && !data ? (
      <ErrorCard message={error} onRetry={() => void retry()} />
    ) : !data || data.rooms.length === 0 ? (
      <NoRoomsState />
    ) : view === "mes" ? (
      <DayList
        bookings={dayBookings}
        blocks={dayBlocks}
        filtersActive={filtersActive}
        onClearFilters={clearFilters}
        onBookingPress={setSelectedBooking}
        onBlockPress={setSelectedBlock}
      />
    ) : (
      <DayTimeline
        isToday={selectedDay === today}
        bookings={dayBookings}
        blocks={dayBlocks}
        filtersActive={filtersActive}
        onClearFilters={clearFilters}
        onBookingPress={setSelectedBooking}
        onBlockPress={setSelectedBlock}
      />
    );

  // Transição do período (0.16.0): só o calendário (grade/faixa) e a
  // visualização das reservas deslizam. O título da data, as setas, o
  // "+" e o cabeçalho da seção ficam fora da área animada, parados.
  const periodKey = `${view}-${view === "mes" ? selectedDay.slice(0, 7) : startOfWeek(selectedDay)}`;
  const periodEntering = reducedMotion
    ? FadeIn.duration(120)
    : direction === 1
      ? FadeInRight.duration(280)
      : FadeInLeft.duration(280);
  const periodExiting = reducedMotion
    ? FadeOut.duration(100)
    : direction === 1
      ? FadeOutLeft.duration(200)
      : FadeOutRight.duration(200);

  return (
    <Screen
      dockClearance
      title="Agenda"
      refreshing={refreshing}
      onRefresh={() => void refresh()}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Nova reserva"
        onPress={newBooking}
        className="ml-auto h-11 flex-row gap-2 px-2 pr-3 items-center justify-center rounded-full border-2 border-border border-dotted bg-surface active:opacity-70"
      >
        <MaterialSymbol
          name="add"
          size={24}
          color={colors.foreground}
        />
        <Text className="text-foreground">Nova reserva</Text>
      </Pressable>
      <View className="gap-5">
        {view === "mes" ? (
          <>
        {/* Topo da foto (esquerda): data + dia da semana, setas de mês. */}
        <View className="flex-row items-center justify-between">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abrir a linha do tempo da semana"
            onPress={() => changeView("semana")}
            className="flex-1 flex-row items-center gap-1 active:opacity-70"
          >
            <Text className="text-[15px] text-muted" numberOfLines={1}>
              <Text className="font-bold text-foreground">
                {dateLabel(selectedDay)}
              </Text>{" "}
              {formatWeekdayLong(selectedDay)}
              {selectedDay === today ? " · hoje" : ""}
            </Text>
            <MaterialSymbol
              name="expand_more"
              size={20}
              color={colors.primary}
            />
          </Pressable>
          <View className="flex-row items-center gap-3">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mês anterior"
              onPress={() => movePeriod(-1)}
              className="h-9 w-9 items-center justify-center border border-border bg-surface active:opacity-70 rounded-full"
            >
              <MaterialSymbol
                name="chevron_left"
                size={24}
                color={colors.primary}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Próximo mês"
              onPress={() => movePeriod(1)}
              className="h-9 w-9 items-center justify-center border border-border bg-surface active:opacity-70 rounded-full"
            >
              <MaterialSymbol
                name="chevron_right"
                size={24}
                color={colors.primary}
              />
            </Pressable>
          </View>
        </View>
          </>
        ) : (
          <>
        {/* Topo da foto (direita): voltar, "Esta semana" + data, "+". */}
        <View className="flex-row items-center gap-3">
          {/* <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar para o mês"
            onPress={() => changeView("mes")}
            className="h-11 w-11 items-center justify-center rounded-full border border-border bg-surface active:opacity-70"
          >
            <MaterialSymbol
              name="arrow_back"
              size={22}
              color={colors.primary}
            />
          </Pressable> */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abrir o calendário do mês"
            onPress={() => changeView("mes")}
            className="flex-1 active:opacity-70"
          >
            <Text className="text-xs text-muted">
              {week.includes(today) ? "Esta semana" : "Semana"}
            </Text>
            <View className="flex-row items-center gap-1">
              <Text className="text-[15px] text-muted" numberOfLines={1}>
                <Text className="font-bold text-foreground">
                  {dateLabel(selectedDay)}
                </Text>{" "}
                {formatWeekdayLong(selectedDay)}
                {selectedDay === today ? " · hoje" : ""}
              </Text>
              <MaterialSymbol
                name="expand_more"
                size={20}
                color={colors.primary}
              />
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Semana anterior"
            onPress={() => movePeriod(-1)}
            className="h-9 w-9 items-center justify-center border border-border bg-surface active:opacity-70 rounded-full"
          >
            <MaterialSymbol
              name="chevron_left"
              size={24}
              color={colors.primary}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Próxima semana"
            onPress={() => movePeriod(1)}
            className="h-9 w-9 items-center justify-center border border-border bg-surface active:opacity-70 rounded-full"
          >
            <MaterialSymbol
              name="chevron_right"
              size={24}
              color={colors.primary}
            />
          </Pressable>
          {/* Nova reserva: circular igual ao botão de voltar (comentado
              acima), no canto superior direito (0.12.0). */}
          {/* <Pressable
            accessibilityRole="button"
            accessibilityLabel="Nova reserva"
            onPress={newBooking}
            className="h-11 w-11 items-center justify-center rounded-full border border-border bg-surface active:opacity-70"
          >
            <MaterialSymbol
              name="add"
              size={24}
              color={colors.primary}
            />
          </Pressable> */}
        </View>
          </>
        )}

        <Animated.View
          key={periodKey}
          entering={periodEntering}
          exiting={periodExiting}
        >
          {view === "mes" ? (
            <>
        {/* Grade do mês: semana começa na segunda (convenção do app). */}
        <View>
          <View className="flex-row">
            {week.map((day) => (
              <Text
                key={day}
                className="flex-1 text-center text-xs font-medium capitalize text-muted"
              >
                {formatWeekdayShort(day)}
              </Text>
            ))}
          </View>
          <View className="mt-1">
            {chunkWeeks(grid).map((row) => (
              <View key={row[0]} className="flex-row">
                {row.map((day) => {
                  const selected = day === selectedDay;
                  const inMonth =
                    parseDayKey(day).month === parseDayKey(selectedDay).month;
                  const dots = dayDots(
                    filteredBookings,
                    filteredBlocks,
                    day,
                    colors,
                  );
                  return (
                    <Pressable
                      key={day}
                      accessibilityRole="button"
                      accessibilityLabel={formatDayLong(day)}
                      accessibilityState={{ selected }}
                      onPress={() => setSelectedDay(day)}
                      className="flex-1 items-center py-1 active:opacity-60"
                    >
                      <View
                        className="h-9 w-9 items-center justify-center rounded-full"
                        style={
                          selected
                            ? { backgroundColor: colors.primary }
                            : day === today
                              ? {
                                  borderWidth: 1.5,
                                  borderColor: colors.primary,
                                }
                              : undefined
                        }
                      >
                        <Text
                          className="text-[15px]"
                          style={{
                            fontVariant: ["tabular-nums"],
                            fontWeight:
                              selected || day === today ? "700" : "500",
                            color: selected
                              ? colors.onPrimary
                              : inMonth
                                ? colors.foreground
                                : colors.muted,
                            opacity: inMonth || selected ? 1 : 0.45,
                          }}
                        >
                          {Number(day.slice(8, 10))}
                        </Text>
                      </View>
                      <View className="mt-0.5 h-1.5 flex-row items-center gap-[3px]">
                        {dots.map((color, i) => (
                          <View
                            key={i}
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
            </>
          ) : (
            <>
        {/* Faixa da semana da foto: selecionado preto e sublinhado. */}
        <View className="flex-row">
          {week.map((day) => {
            const selected = day === selectedDay;
            const dots = dayDots(
              filteredBookings,
              filteredBlocks,
              day,
              colors,
            );
            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={formatDayLong(day)}
                accessibilityState={{ selected }}
                onPress={() => setSelectedDay(day)}
                className="flex-1 items-center active:opacity-60"
              >
                <Text
                  className="text-xs capitalize"
                  style={{
                    color: selected ? colors.primary : colors.muted,
                    fontWeight: selected ? "700" : "500",
                    textDecorationLine: selected ? "underline" : "none",
                  }}
                >
                  {formatWeekdayShort(day)}
                </Text>
                <View
                  className="mt-1.5 h-9 w-9 items-center justify-center rounded-[10px]"
                  style={
                    selected
                      ? { backgroundColor: colors.primary }
                      : day === today
                        ? { borderWidth: 1.5, borderColor: colors.primary }
                        : undefined
                  }
                >
                  <Text
                    className="text-[15px]"
                    style={{
                      fontVariant: ["tabular-nums"],
                      fontWeight: selected || day === today ? "700" : "500",
                      color: selected
                        ? colors.onPrimary
                        : colors.foreground,
                    }}
                  >
                    {Number(day.slice(8, 10))}
                  </Text>
                </View>
                <View className="mt-1 h-1.5 flex-row items-center gap-[3px]">
                  {dots.map((color, i) => (
                    <View
                      key={i}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
            </>
          )}
        </Animated.View>

        <SectionHeader
          title={
            view === "semana"
              ? "Linha do dia"
              : selectedDay === today
                ? "Reservas de hoje"
                : "Reservas do dia"
          }
          expanded={showFilters}
          filtersActive={filtersActive}
          onToggle={() => setShowFilters((v) => !v)}
          onNew={view === "mes" ? newBooking : undefined}
        />
        {filtersPanel}
        <Animated.View
          key={`reservas-${periodKey}`}
          entering={periodEntering}
          exiting={periodExiting}
        >
          {content}
        </Animated.View>
      </View>

      <NewBookingModal
        open={newBookingOpen}
        initialDay={selectedDay}
        onClose={() => setNewBookingOpen(false)}
        onCreated={(day) => {
          setSelectedDay(day);
          setDirection(1);
          setView("semana");
          void refresh();
        }}
      />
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

/** Título da seção + chevron de filtros + botão "+" da foto (primário aqui). */
function SectionHeader({
  title,
  expanded,
  filtersActive,
  onToggle,
  onNew,
}: {
  title: string;
  expanded: boolean;
  filtersActive: boolean;
  onToggle: () => void;
  /** Sem onNew, a seção não mostra o botão "+" (semana, 0.12.0). */
  onNew?: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View className="flex-row items-center justify-between">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          expanded
            ? "Fechar filtros e janelas livres"
            : "Abrir filtros e janelas livres"
        }
        accessibilityState={{ expanded }}
        onPress={onToggle}
        className="flex-row items-center gap-1.5 active:opacity-70"
      >
        <Text className="text-[22px] font-bold text-foreground">{title}</Text>
        <MaterialSymbol
          name="expand_more"
          size={24}
          color={colors.primary}
          style={expanded ? { transform: [{ rotate: "180deg" }] } : undefined}
        />
        {filtersActive ? (
          <View
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: colors.primary }}
          />
        ) : null}
      </Pressable>
      {/* {onNew ? <NewButton onPress={onNew} /> : null} */}
    </View>
  );
}

// function NewButton({ onPress }: { onPress: () => void }) {
//   const { colors } = useAppTheme();
//   return (
//     <Pressable
//       accessibilityRole="button"
//       accessibilityLabel="Nova reserva"
//       onPress={onPress}
//       className="absolute right-0 top-[-571] h-11 w-11 items-center justify-center rounded-full border border-border bg-surface active:opacity-70"
//     >
//       <MaterialSymbol name="add" size={24} color={colors.primary} />
//     </Pressable>
//   );
// }

type DayEntry =
  | { kind: "booking"; at: string; booking: BookingDetailed }
  | { kind: "block"; at: string; block: BlockDetailed };

function dayEntries(
  bookings: BookingDetailed[],
  blocks: BlockDetailed[],
): DayEntry[] {
  return [
    ...bookings.map(
      (booking): DayEntry => ({
        kind: "booking",
        at: booking.starts_at,
        booking,
      }),
    ),
    ...blocks.map(
      (block): DayEntry => ({ kind: "block", at: block.starts_at, block }),
    ),
  ].sort((a, b) => a.at.localeCompare(b.at));
}

function EmptyDay({
  filtersActive,
  onClearFilters,
}: {
  filtersActive: boolean;
  onClearFilters: () => void;
}) {
  return (
    <View className="gap-3">
      <EmptyState
        icon="event_available"
        title={
          filtersActive
            ? "Nenhuma reserva com esses filtros neste dia"
            : "Nenhuma reserva neste dia"
        }
        description={
          filtersActive
            ? "Tente outro dia ou limpe os filtros."
            : "Todas as salas livres neste dia. Toque no + para reservar."
        }
      />
      {filtersActive ? (
        <Button variant="outline" size="lg" onPress={onClearFilters}>
          Limpar filtros
        </Button>
      ) : null}
    </View>
  );
}

/** Lista do dia da foto (esquerda): ícone circular, categoria, título, horário. */
function DayList({
  bookings,
  blocks,
  filtersActive,
  onClearFilters,
  onBookingPress,
  onBlockPress,
}: {
  bookings: BookingDetailed[];
  blocks: BlockDetailed[];
  filtersActive: boolean;
  onClearFilters: () => void;
  onBookingPress: (booking: BookingDetailed) => void;
  onBlockPress: (block: BlockDetailed) => void;
}) {
  const { colors } = useAppTheme();
  const entries = dayEntries(bookings, blocks);
  if (entries.length === 0) {
    return (
      <EmptyDay filtersActive={filtersActive} onClearFilters={onClearFilters} />
    );
  }
  return (
    <View>
      {entries.map((entry, index) => {
        const last = index === entries.length - 1;
        if (entry.kind === "booking") {
          const b = entry.booking;
          const color = roomColor(b.roomColor, colors);
          return (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={`Reserva de ${b.professionalName}, ${b.roomName}, ${formatTimeRange(b.starts_at, b.ends_at)}`}
              onPress={() => onBookingPress(b)}
              className="flex-row gap-3.5 active:opacity-70"
            >
              <View
                className="mt-0.5 h-9 w-9 items-center justify-center rounded-full border-[1.5px]"
                style={{ borderColor: color }}
              >
                <MaterialSymbol
                  name={b.series_id ? "event_repeat" : "meeting_room"}
                  size={18}
                  color={color}
                />
              </View>
              <View
                className={`flex-1 pb-4 ${last ? "" : "border-b border-border"}`}
              >
                <Text className="text-xs text-muted">
                  {b.roomTypeName}
                  {b.series_id ? " · recorrente" : ""}
                </Text>
                <Text className="mt-0.5 text-[15px] font-bold leading-5 text-foreground">
                  {b.professionalName}
                </Text>
                <Text
                  className="mt-1 text-[13px] text-muted"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {formatTimeRange(b.starts_at, b.ends_at)} · {b.roomName}
                </Text>
              </View>
            </Pressable>
          );
        }
        const block = entry.block;
        return (
          <Pressable
            key={block.id}
            accessibilityRole="button"
            accessibilityLabel={`Bloqueio de ${block.roomName}, ${formatTimeRange(block.starts_at, block.ends_at)}`}
            onPress={() => onBlockPress(block)}
            className="flex-row gap-3.5 active:opacity-70"
          >
            <View
              className="mt-0.5 h-9 w-9 items-center justify-center rounded-full border-[1.5px]"
              style={{ borderColor: colors.primary }}
            >
              <MaterialSymbol
                name="block"
                size={18}
                color={colors.accentStrong}
              />
            </View>
            <View
              className={`flex-1 pb-4 ${last ? "" : "border-b border-border"}`}
            >
              <Text className="text-xs text-muted">Bloqueio</Text>
              <Text className="mt-0.5 text-[15px] font-bold leading-5 text-foreground">
                {block.roomName} bloqueada
              </Text>
              <Text
                className="mt-1 text-[13px] text-muted"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {formatTimeRange(block.starts_at, block.ends_at)}
                {block.reason ? ` · ${block.reason}` : ""}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Linha do tempo por horas da foto (direita), cards pastel na cor da sala. */
function DayTimeline({
  isToday,
  bookings,
  blocks,
  filtersActive,
  onClearFilters,
  onBookingPress,
  onBlockPress,
}: {
  isToday: boolean;
  bookings: BookingDetailed[];
  blocks: BlockDetailed[];
  filtersActive: boolean;
  onClearFilters: () => void;
  onBookingPress: (booking: BookingDetailed) => void;
  onBlockPress: (block: BlockDetailed) => void;
}) {
  const { colors } = useAppTheme();
  const entries = dayEntries(bookings, blocks);

  if (entries.length === 0) {
    return (
      <EmptyDay filtersActive={filtersActive} onClearFilters={onClearFilters} />
    );
  }

  // Faixa de horas: cobre os itens do dia com respiro, sem esconder
  // reservas fora da faixa de exibição.
  const startHours = entries.map((e) =>
    Math.floor(minutesOfDay(new Date(e.at)) / 60),
  );
  const endHours = entries.map((e) => {
    const end = e.kind === "booking" ? e.booking.ends_at : e.block.ends_at;
    return Math.ceil(minutesOfDay(new Date(end)) / 60);
  });
  const firstHour = Math.max(
    0,
    Math.min(DISPLAY_START_HOUR + 2, Math.min(...startHours) - 1),
  );
  const lastHour = Math.min(
    23,
    Math.max(firstHour + 4, Math.max(...endHours)),
  );
  const hours = Array.from(
    { length: lastHour - firstHour + 1 },
    (_, i) => firstHour + i,
  );
  const nowMinutes = isToday ? minutesOfDay(new Date()) : null;

  return (
    <View>
      {hours.map((hour) => {
        const hourEntries = entries.filter(
          (e) => Math.floor(minutesOfDay(new Date(e.at)) / 60) === hour,
        );
        const showNow =
          nowMinutes !== null && Math.floor(nowMinutes / 60) === hour;
        return (
          <View key={hour} className="flex-row">
            <View className="w-10 pr-2 pt-1">
              <Text
                className="text-right text-[13px] font-medium text-muted"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {String(hour).padStart(2, "0")}
              </Text>
              <Text className="text-right text-[10px] uppercase text-muted">
                h
              </Text>
            </View>
            <View className="min-h-[68px] flex-1 border-t border-border pb-3 pl-3 pt-2">
              {showNow ? (
                <View className="mb-2 flex-row items-center gap-2">
                  <View
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: colors.primary }}
                  />
                  <View
                    className="flex-1 border-t border-dashed"
                    style={{ borderColor: colors.primary }}
                  />
                  <Text
                    className="text-[11px] font-semibold"
                    style={{
                      color: colors.primary,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    agora {formatTime(new Date())}
                  </Text>
                </View>
              ) : null}
              <View className="gap-2.5">
                {hourEntries.map((entry) =>
                  entry.kind === "booking" ? (
                    <TimelineBookingCard
                      key={entry.booking.id}
                      booking={entry.booking}
                      onPress={() => onBookingPress(entry.booking)}
                    />
                  ) : (
                    <Pressable
                      key={entry.block.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Bloqueio de ${entry.block.roomName}, ${formatTimeRange(entry.block.starts_at, entry.block.ends_at)}`}
                      onPress={() => onBlockPress(entry.block)}
                      className="rounded-2xl bg-surface-muted p-3.5 active:opacity-80"
                    >
                      <View className="flex-row items-start gap-2">
                        <Text className="flex-1 text-[15px] font-bold text-foreground">
                          {entry.block.roomName} bloqueada
                        </Text>
                        <MaterialSymbol
                          name="block"
                          size={18}
                          color={colors.accentStrong}
                        />
                      </View>
                      <Text className="mt-0.5 text-xs text-muted">
                        Bloqueio
                        {entry.block.reason ? ` · ${entry.block.reason}` : ""}
                      </Text>
                      <View className="mt-2.5 flex-row items-center gap-1.5">
                        <MaterialSymbol
                          name="schedule"
                          size={16}
                          color={colors.muted}
                        />
                        <Text
                          className="text-[13px] text-muted"
                          style={{ fontVariant: ["tabular-nums"] }}
                        >
                          {formatTimeRange(
                            entry.block.starts_at,
                            entry.block.ends_at,
                          )}
                        </Text>
                      </View>
                    </Pressable>
                  ),
                )}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function TimelineBookingCard({
  booking,
  onPress,
}: {
  booking: BookingDetailed;
  onPress: () => void;
}) {
  const { colors, scheme } = useAppTheme();
  const color = roomColor(booking.roomColor, colors);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Reserva de ${booking.professionalName}, ${booking.roomName}, ${formatTimeRange(booking.starts_at, booking.ends_at)}`}
      onPress={onPress}
      className="rounded-2xl p-3.5 active:opacity-80"
      style={{ backgroundColor: pastel(color, scheme) }}
    >
      <View className="flex-row items-start gap-2">
        <Text className="flex-1 text-[15px] font-bold leading-5 text-foreground">
          {booking.professionalName}
        </Text>
        <MaterialSymbol
          name={booking.series_id ? "event_repeat" : "meeting_room"}
          size={18}
          color={colors.muted}
        />
      </View>
      <Text className="mt-0.5 text-xs text-muted">
        {booking.roomTypeName} · {booking.roomName}
        {booking.series_id ? " · recorrente" : ""}
      </Text>
      <View className="mt-2.5 flex-row items-center gap-1.5">
        <MaterialSymbol name="schedule" size={16} color={colors.muted} />
        <Text
          className="flex-1 text-[13px] text-muted"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {formatTimeRange(booking.starts_at, booking.ends_at)}
        </Text>
        <ProfileAvatar
          name={booking.professionalName}
          avatarPath={booking.professionalAvatarPath}
          size={28}
          fallbackBackground={colors.foreground}
          fallbackForeground={colors.background}
        />
      </View>
    </Pressable>
  );
}

/** "14 de dez. de 2026" — o "10 Mar, 23" da foto em pt-BR. */
function dateLabel(day: DayKey): string {
  const { year, month, day: dayOfMonth } = parseDayKey(day);
  return `${dayOfMonth} de ${MONTH_SHORT[month - 1]}. de ${year}`;
}

/** Grade do mês do dia: semanas completas (seg–dom) cobrindo o mês. */
function monthGrid(day: DayKey): DayKey[] {
  const { year, month } = parseDayKey(day);
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const nextMonth =
    month === 12
      ? `${year + 1}-01-01`
      : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const last = addDays(nextMonth, -1);
  const start = startOfWeek(first);
  const end = addDays(startOfWeek(last), 6);
  const days: DayKey[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

function chunkWeeks(grid: DayKey[]): DayKey[][] {
  const rows: DayKey[][] = [];
  for (let i = 0; i < grid.length; i += 7) rows.push(grid.slice(i, i + 7));
  return rows;
}

/** Mesmo dia no mês vizinho, limitado ao último dia do mês de destino. */
function addMonths(day: DayKey, amount: number): DayKey {
  const { year, month, day: dayOfMonth } = parseDayKey(day);
  const total = year * 12 + (month - 1) + amount;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  const firstOfNext =
    targetMonth === 12
      ? `${targetYear + 1}-01-01`
      : `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-01`;
  const lastDay = Number(addDays(firstOfNext, -1).slice(8, 10));
  const clamped = Math.min(dayOfMonth, lastDay);
  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}

/** Até 3 pontinhos: cores das salas com reserva no dia (+ terracota se há bloqueio). */
function dayDots(
  bookings: BookingDetailed[],
  blocks: BlockDetailed[],
  day: DayKey,
  colors: ThemeColors,
): string[] {
  const dots: string[] = [];
  for (const booking of bookingsOnDay(bookings, day)) {
    const color = roomColor(booking.roomColor, colors);
    if (!dots.includes(color)) dots.push(color);
    if (dots.length === 3) return dots;
  }
  if (blocksOnDay(blocks, day).length > 0 && dots.length < 3) {
    dots.push(colors.accent);
  }
  return dots;
}

/** Cor da sala vinda do banco; sem cor válida, a primária do tema. */
function roomColor(color: string | null, colors: ThemeColors): string {
  return color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : colors.primary;
}

/** Versão pastel da cor da sala para o card da linha do tempo. */
function pastel(hex: string, scheme: "light" | "dark"): string {
  return `${hex}${scheme === "dark" ? "38" : "24"}`;
}

