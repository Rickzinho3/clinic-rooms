import { useRouter } from "expo-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, useColorScheme, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAgendaData, invalidateAgendaCache } from "../hooks/use-agenda-data";
import type { AgendaData } from "../lib/agenda-data";
import { findLocalConflicts } from "../lib/availability";
import { useAuth } from "../lib/auth";
import {
  cancelBookingSeries,
  createBooking,
  createBookingSeries,
  traduzErroReserva,
  updateBooking,
  type SeriesResult,
} from "../lib/booking-mutations";
import { DEFAULT_SESSION_MINUTES } from "../lib/config";
import {
  addDays,
  dayKeyOf,
  dayRangeUtc,
  formatDayFull,
  formatDayLong,
  formatDayMonth,
  formatTimeRange,
  formatWeekdayLong,
  formatWeekdayShort,
  instantForLocal,
  minutesOfDay,
  startOfWeek,
  todayKey,
  weekDays,
  type DayKey,
} from "../lib/dates";
import { palette } from "../lib/theme";
import type { Booking, SeriesFrequency } from "../lib/types";
import {
  BlockRow,
  BookingRow,
  Chip,
  ErrorCard,
  NoRoomsState,
  RoomDot,
  SkeletonCards,
} from "./agenda-ui";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
} from "./bottom-sheet";
import { Button } from "./button";
import { EmptyState } from "./EmptyState";
import { MaterialSymbol, type MaterialSymbolName } from "./MaterialSymbol";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";
import { SlideButton, type SlideButtonState } from "./slide-button";
import { Switch } from "./switch";
import { toast } from "./toast";
import { WheelPicker } from "./wheel-picker";

/**
 * Formulário de reserva (fase 4): criar (avulsa ou recorrente) e editar.
 *
 * Desenho: tela cheia rolável em passos numerados — são muitas escolhas e
 * dois wheel-pickers de horário; numa folha inferior a rolagem brigaria com
 * as rodas. Confirmar é slide-button: gesto deliberado, sem toque acidental,
 * com estados de carregando/sucesso/erro embutidos.
 *
 * Grade de 10 em 10 minutos: a sessão padrão de 50 min cai sempre na grade
 * e a roda fica curta o bastante para girar rápido. Horário fora da grade
 * (reserva antiga editada) entra como opção extra, sem ser arredondado.
 * Início e fim no mesmo dia: reserva que cruza a meia-noite não é criada
 * por esta tela (o banco aceita; a série recorrente, não).
 */

const STEP_MINUTES = 10;
const LAST_MINUTE = 23 * 60 + 50;

export function minutesToLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function labelToMinutes(label: string): number {
  const [h, m] = label.split(":").map(Number);
  return h * 60 + m;
}

export function timeOptions(extraMinutes: number[]): string[] {
  const set = new Set<number>();
  for (let m = 0; m <= LAST_MINUTE; m += STEP_MINUTES) set.add(m);
  for (const m of extraMinutes) if (m >= 0 && m <= LAST_MINUTE) set.add(m);
  return [...set].sort((a, b) => a - b).map(minutesToLabel);
}

function modalityIcon(name: string): MaterialSymbolName {
  const n = name.toLowerCase();
  if (n.includes("lúdico") || n.includes("ludico") || n.includes("infantil"))
    return "child_care";
  if (n.includes("casal")) return "favorite";
  if (n.includes("grupo")) return "groups";
  return "self_improvement";
}

function daysBetween(a: DayKey, b: DayKey): number {
  const ms =
    Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86400000);
}

export function BookingForm({
  booking,
  initialDay,
  initialRoomId,
}: {
  /** Presente = edição (já validada pela tela: dona/admin e futura). */
  booking?: Booking;
  initialDay?: DayKey;
  initialRoomId?: string;
}) {
  const router = useRouter();
  const { profile } = useAuth();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const isEdit = Boolean(booking);
  const isAdmin = profile?.role === "admin";
  const today = todayKey();

  const [day, setDay] = useState<DayKey>(() => {
    if (booking) return dayKeyOf(new Date(booking.starts_at));
    return initialDay && initialDay >= today ? initialDay : today;
  });
  const [typeId, setTypeId] = useState(booking?.room_type_id ?? "");
  const [roomId, setRoomId] = useState(booking?.room_id ?? initialRoomId ?? "");
  const [professionalId, setProfessionalId] = useState(
    booking?.professional_id ?? profile?.id ?? "",
  );
  const [startMin, setStartMin] = useState(() => {
    if (booking) return minutesOfDay(new Date(booking.starts_at));
    if (day === today) {
      const next =
        Math.ceil((minutesOfDay(new Date()) + 30) / STEP_MINUTES) * STEP_MINUTES;
      return Math.min(Math.max(next, 6 * 60), 22 * 60);
    }
    return 9 * 60;
  });
  const [endMin, setEndMin] = useState(() =>
    booking
      ? minutesOfDay(new Date(booking.ends_at))
      : Math.min(startMin + DEFAULT_SESSION_MINUTES, LAST_MINUTE),
  );
  const [repeat, setRepeat] = useState(false);
  const [frequency, setFrequency] = useState<SeriesFrequency>("semanal");
  const [endsOn, setEndsOn] = useState<DayKey>(() => addDays(day, 49));
  const [submitting, setSubmitting] = useState(false);
  const [slideState, setSlideState] = useState<SlideButtonState>("idle");
  const [formError, setFormError] = useState<string | null>(null);
  const [seriesResult, setSeriesResult] = useState<SeriesResult | null>(null);
  const [cancellingEmptySeries, setCancellingEmptySeries] = useState(false);

  // Dados da semana do dia escolhido (salas, modalidades, profissionais,
  // reservas e bloqueios para o aviso de conflito local).
  const range = useMemo(
    () => dayRangeUtc(startOfWeek(day), addDays(startOfWeek(day), 7)),
    [day],
  );
  const { data, loading, error, retry } = useAgendaData(range.start, range.end);
  // Ao trocar de semana, mantém o último dado na tela (sem piscar skeleton)
  // e trava o confirmar até a disponibilidade nova chegar.
  const [lastData, setLastData] = useState<AgendaData | null>(null);
  if (data && data !== lastData) setLastData(data);
  const effective = data ?? lastData;
  const availabilityLoading = loading && !data;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Padrões derivados (sem efeito): profissional = quem está logado;
  // modalidade inicial = a da sala pedida ou a primeira; sala única
  // compatível entra sozinha e sala incompatível não vale.
  const effectiveProfessionalId = professionalId || profile?.id || "";
  const defaultTypeId = isEdit
    ? ""
    : (effective?.rooms.find((r) => r.id === initialRoomId)?.roomTypes[0]?.id ??
      effective?.roomTypes[0]?.id ??
      "");
  const effectiveTypeId = typeId || defaultTypeId;

  const compatibleRooms = useMemo(() => {
    if (!effective || !effectiveTypeId) return [];
    return effective.rooms.filter((room) =>
      room.roomTypes.some((t) => t.id === effectiveTypeId),
    );
  }, [effective, effectiveTypeId]);

  const effectiveRoomId = compatibleRooms.some((r) => r.id === roomId)
    ? roomId
    : compatibleRooms.length === 1
      ? compatibleRooms[0].id
      : "";

  const selectedType = effective?.roomTypes.find((t) => t.id === effectiveTypeId);
  const selectedRoom = effective?.rooms.find((r) => r.id === effectiveRoomId);
  const selectedProfessional = effective?.professionals.find(
    (p) => p.id === effectiveProfessionalId,
  );

  const startsAt = useMemo(
    () => instantForLocal(day, Math.floor(startMin / 60), startMin % 60),
    [day, startMin],
  );
  const endsAt = useMemo(
    () => instantForLocal(day, Math.floor(endMin / 60), endMin % 60),
    [day, endMin],
  );

  const conflicts = useMemo(() => {
    if (!effective || !effectiveRoomId || endMin <= startMin) return [];
    return findLocalConflicts(
      effectiveRoomId,
      startsAt,
      endsAt,
      effective.bookings,
      effective.blocks,
      booking?.id,
    );
  }, [effective, effectiveRoomId, startsAt, endsAt, startMin, endMin, booking]);

  const roomDayEntries = useMemo(() => {
    if (!effective || !effectiveRoomId) return { bookings: [], blocks: [] };
    const dayStart = instantForLocal(day).getTime();
    const dayEnd = instantForLocal(addDays(day, 1)).getTime();
    const touches = (s: string, e: string) =>
      new Date(s).getTime() < dayEnd && new Date(e).getTime() > dayStart;
    return {
      bookings: effective.bookings.filter(
        (b) => b.room_id === effectiveRoomId && touches(b.starts_at, b.ends_at),
      ),
      blocks: effective.blocks.filter(
        (b) => b.room_id === effectiveRoomId && touches(b.starts_at, b.ends_at),
      ),
    };
  }, [effective, effectiveRoomId, day]);

  const occurrenceCount = useMemo(() => {
    if (!repeat) return 1;
    const diff = daysBetween(day, endsOn);
    if (diff < 0) return 0;
    return Math.floor(diff / (frequency === "semanal" ? 7 : 14)) + 1;
  }, [repeat, day, endsOn, frequency]);

  const problem: string | null = (() => {
    if (!effective) return null;
    if (effective.rooms.length === 0) return null; // estado vazio próprio
    if (!effectiveTypeId) return "Escolha a modalidade para continuar.";
    if (compatibleRooms.length === 0)
      return "Nenhuma sala atende esta modalidade ainda.";
    if (!effectiveRoomId) return "Escolha a sala para continuar.";
    if (!effectiveProfessionalId) return "Escolha a profissional responsável.";
    if (endMin <= startMin)
      return "O horário final precisa ser depois do inicial.";
    if (startsAt.getTime() <= nowMs)
      return "Este horário já passou. Escolha um horário futuro.";
    if (repeat && endsOn < day)
      return "A data de término da repetição é anterior à data inicial.";
    if (repeat && occurrenceCount > 120)
      return "A repetição geraria ocorrências demais (máximo 120). Encurte o período.";
    if (repeat && daysBetween(day, endsOn) > 731)
      return "A repetição pode durar no máximo 2 anos. Encurte o período.";
    if (conflicts.length > 0)
      return "Este horário conflita com uma reserva ou bloqueio da sala (veja abaixo).";
    if (availabilityLoading)
      return "Atualizando a disponibilidade desta semana…";
    return null;
  })();

  function goToAgenda(targetDay: DayKey) {
    router.navigate({ pathname: "/agenda", params: { dia: targetDay } });
  }

  async function handleConfirm() {
    if (submitting || problem || !profile) return;
    setSubmitting(true);
    setSlideState("loading");
    setFormError(null);
    try {
      if (isEdit && booking) {
        await updateBooking(booking.id, {
          roomId: effectiveRoomId,
          roomTypeId: effectiveTypeId,
          professionalId: effectiveProfessionalId,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
        });
        invalidateAgendaCache();
        setSlideState("success");
        toast("Reserva atualizada", {
          status: "success",
          description: `${selectedRoom?.name ?? "Sala"} · ${formatDayMonth(day)} · ${minutesToLabel(startMin)}–${minutesToLabel(endMin)}`,
        });
        setTimeout(() => goToAgenda(day), 450);
        return;
      }
      if (repeat) {
        const result = await createBookingSeries({
          roomId: effectiveRoomId,
          roomTypeId: effectiveTypeId,
          professionalId: effectiveProfessionalId,
          frequency,
          startsOn: day,
          endsOn,
          startTime: minutesToLabel(startMin),
          endTime: minutesToLabel(endMin),
        });
        invalidateAgendaCache();
        if (result.conflictCount === 0) {
          setSlideState("success");
          toast("Série de reservas criada", {
            status: "success",
            description: `${result.createdCount} ${result.createdCount === 1 ? "ocorrência reservada" : "ocorrências reservadas"}, ${frequency === "semanal" ? "toda semana" : "a cada duas semanas"}.`,
          });
          setTimeout(() => goToAgenda(result.created[0] ?? day), 450);
        } else {
          // Sucesso parcial (ou zero): mostra o resultado honesto, sem fingir.
          setSlideState("idle");
          setSeriesResult(result);
        }
        return;
      }
      await createBooking(
        {
          roomId: effectiveRoomId,
          roomTypeId: effectiveTypeId,
          professionalId: effectiveProfessionalId,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
        },
        profile.id,
      );
      invalidateAgendaCache();
      setSlideState("success");
      toast("Reserva criada", {
        status: "success",
        description: `${selectedRoom?.name ?? "Sala"} · ${formatDayMonth(day)} · ${minutesToLabel(startMin)}–${minutesToLabel(endMin)}`,
      });
      setTimeout(() => goToAgenda(day), 450);
    } catch (err) {
      const message = traduzErroReserva(err);
      setFormError(message);
      setSlideState("error");
      toast(isEdit ? "Não foi possível salvar" : "Não foi possível reservar", {
        status: "error",
        description: message,
      });
      setTimeout(() => setSlideState("idle"), 1400);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelEmptySeries() {
    if (!seriesResult?.seriesId || cancellingEmptySeries) return;
    setCancellingEmptySeries(true);
    try {
      await cancelBookingSeries(seriesResult.seriesId);
      invalidateAgendaCache();
      toast("Série vazia cancelada", { status: "success" });
      setSeriesResult(null);
      goToAgenda(day);
    } catch (err) {
      toast("Não foi possível cancelar a série", {
        status: "error",
        description: traduzErroReserva(err),
      });
    } finally {
      setCancellingEmptySeries(false);
    }
  }

  const startOptions = useMemo(
    () => timeOptions(booking ? [minutesOfDay(new Date(booking.starts_at))] : []),
    [booking],
  );
  const endOptions = useMemo(
    () => timeOptions(booking ? [minutesOfDay(new Date(booking.ends_at))] : []),
    [booking],
  );

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
      <ScrollView
        contentContainerClassName="px-5 pb-10 pt-4"
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-row items-center gap-3">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            onPress={() => router.back()}
            className="h-10 w-10 items-center justify-center rounded-full bg-surface active:opacity-70"
          >
            <MaterialSymbol name="arrow_back" size={22} color={colors.foreground} />
          </Pressable>
          <View className="flex-1">
            <Text className="text-[24px] font-bold text-foreground">
              {isEdit ? "Editar reserva" : "Nova reserva"}
            </Text>
            <Text className="text-sm text-muted">
              {isEdit
                ? "Ajuste e deslize para salvar."
                : "Modalidade, sala, dia e horário — sem conflito."}
            </Text>
          </View>
        </View>

        <View className="mt-6 gap-4">
          {!effective && loading ? (
            <SkeletonCards />
          ) : !effective && error ? (
            <ErrorCard message={error} onRetry={() => void retry()} />
          ) : !effective ? (
            <SkeletonCards />
          ) : effective.rooms.length === 0 ? (
            <>
              <NoRoomsState />
              <Text className="px-1 text-sm leading-5 text-muted">
                Sem salas ativas cadastradas não há o que reservar. A
                administração cadastra as salas e liga cada uma às
                modalidades que ela atende; assim que existirem salas, este
                formulário libera.
              </Text>
              {isAdmin ? (
                <Button
                  size="lg"
                  className="w-full"
                  onPress={() => router.push("/admin/salas")}
                >
                  Cadastrar ou reativar sala
                </Button>
              ) : null}
              <Button variant="outline" size="lg" onPress={() => router.back()}>
                Voltar
              </Button>
            </>
          ) : effective.roomTypes.length === 0 ? (
            <>
              <EmptyState
                icon="event_busy"
                title="Nenhuma modalidade ativa"
                description="A administração cadastra e ativa as modalidades de atendimento. Sem modalidade ativa, não é possível reservar."
                phase="Cadastro pela administração"
              />
              {isAdmin ? (
                <Button
                  size="lg"
                  className="w-full"
                  onPress={() => router.push("/admin/modalidades")}
                >
                  Gerenciar modalidades
                </Button>
              ) : null}
              <Button variant="outline" size="lg" onPress={() => router.back()}>
                Voltar
              </Button>
            </>
          ) : (
            <>
              {isEdit && booking?.series_id ? (
                <View className="flex-row items-start gap-2.5 rounded-3xl bg-primary-soft p-4">
                  <MaterialSymbol name="event_repeat" size={20} color={colors.primary} />
                  <Text className="flex-1 text-sm leading-5 text-foreground">
                    Esta reserva faz parte de uma série recorrente. Você está
                    editando só esta ocorrência — as outras datas continuam
                    como estão.
                  </Text>
                </View>
              ) : null}

              <Section step={1} title="Modalidade">
                <View className="flex-row flex-wrap gap-2">
                  {effective.roomTypes.map((type) => {
                    const selected = type.id === effectiveTypeId;
                    return (
                      <Pressable
                        key={type.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setTypeId(type.id)}
                        className={`flex-row items-center gap-2 rounded-full px-4 py-2.5 ${
                          selected ? "bg-primary" : "bg-surface-muted"
                        } active:opacity-70`}
                      >
                        <MaterialSymbol
                          name={modalityIcon(type.name)}
                          size={18}
                          color={selected ? colors.onPrimary : colors.primary}
                          filled={selected}
                        />
                        <Text
                          className={`text-sm font-semibold ${
                            selected ? "text-on-primary" : "text-foreground"
                          }`}
                        >
                          {type.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Section>

              <Section
                step={2}
                title="Sala"
                hint={
                  selectedType
                    ? `Salas que atendem ${selectedType.name}.`
                    : undefined
                }
              >
                {!effectiveTypeId ? (
                  <Text className="text-sm text-muted">
                    Escolha a modalidade para ver as salas compatíveis.
                  </Text>
                ) : compatibleRooms.length === 0 ? (
                  <View className="rounded-2xl bg-surface-muted p-4">
                    <Text className="text-sm font-semibold text-foreground">
                      Nenhuma sala atende {selectedType?.name} ainda
                    </Text>
                    <Text className="mt-1 text-sm leading-5 text-muted">
                      A administração liga cada sala às modalidades que ela
                      atende. Escolha outra modalidade ou fale com a
                      administração.
                    </Text>
                  </View>
                ) : (
                  <View className="gap-2">
                    {compatibleRooms.map((room) => {
                      const selected = room.id === effectiveRoomId;
                      return (
                        <Pressable
                          key={room.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          onPress={() => setRoomId(room.id)}
                          className={`flex-row items-center gap-3 rounded-2xl px-4 py-3 ${
                            selected
                              ? "border-2 border-primary bg-primary-soft"
                              : "border-2 border-transparent bg-surface-muted"
                          } active:opacity-70`}
                        >
                          <RoomDot color={room.color} />
                          <View className="flex-1">
                            <Text className="text-sm font-semibold text-foreground">
                              {room.name}
                            </Text>
                            {room.description ? (
                              <Text className="mt-0.5 text-xs text-muted" numberOfLines={1}>
                                {room.description}
                              </Text>
                            ) : null}
                          </View>
                          <View className="flex-row flex-wrap justify-end gap-1.5">
                            {room.roomTypes.map((t) => (
                              <Chip key={t.id} label={t.name} soft={selected} />
                            ))}
                          </View>
                          {selected ? (
                            <MaterialSymbol
                              name="check_circle"
                              size={20}
                              color={colors.primary}
                              filled
                            />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </Section>

              {isAdmin ? (
                <Section
                  step={3}
                  title="Profissional responsável"
                  hint="Como administração, você pode reservar para outra profissional."
                >
                  <Select value={effectiveProfessionalId} onValueChange={setProfessionalId}>
                    <SelectTrigger
                      accessibilityLabel="Profissional responsável"
                      className="rounded-2xl"
                    >
                      <SelectValue placeholder="Escolha a profissional" />
                    </SelectTrigger>
                    <SelectContent>
                      {effective.professionals.map((professional) => (
                        <SelectItem key={professional.id} value={professional.id}>
                          {professional.display_name}
                          {professional.id === profile?.id ? " (você)" : ""}
                        </SelectItem>
                      ))}
                      {effectiveProfessionalId && !selectedProfessional ? (
                        <SelectItem value={effectiveProfessionalId}>
                          Profissional atual (inativa)
                        </SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
                </Section>
              ) : null}

              <Section step={isAdmin ? 4 : 3} title="Dia">
                <DayStrip value={day} onChange={setDay} minDay={today} />
                <Text className="mt-2 text-sm capitalize text-muted">
                  {formatDayLong(day)}
                  {day === today ? " · hoje" : ""}
                </Text>
              </Section>

              <Section
                step={isAdmin ? 5 : 4}
                title="Horário"
                hint="Horário livre, de 10 em 10 minutos. Ao girar o início, o fim vai para 50 minutos depois — ajuste se precisar."
              >
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <Text className="mb-1 text-center text-xs font-medium text-muted">
                      Início
                    </Text>
                    <WheelPicker
                      accessibilityLabel="Horário de início"
                      options={startOptions}
                      value={minutesToLabel(startMin)}
                      visibleCount={5}
                      itemHeight={36}
                      onValueChange={(value) => setStartMin(labelToMinutes(value))}
                      onValueCommit={(value) => {
                        const start = labelToMinutes(value);
                        setStartMin(start);
                        setEndMin(
                          Math.min(start + DEFAULT_SESSION_MINUTES, LAST_MINUTE),
                        );
                      }}
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="mb-1 text-center text-xs font-medium text-muted">
                      Fim
                    </Text>
                    <WheelPicker
                      accessibilityLabel="Horário de fim"
                      options={endOptions}
                      value={minutesToLabel(endMin)}
                      visibleCount={5}
                      itemHeight={36}
                      onValueChange={(value) => setEndMin(labelToMinutes(value))}
                    />
                  </View>
                </View>
                <Text
                  className="mt-1 text-center text-sm font-medium text-foreground"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {minutesToLabel(startMin)}–{minutesToLabel(endMin)}
                  {endMin > startMin
                    ? ` · ${endMin - startMin} min`
                    : " · o fim precisa ser depois do início"}
                </Text>
              </Section>

              {selectedRoom ? (
                <Section
                  title={`Disponibilidade de ${selectedRoom.name}`}
                  hint={`Reservas e bloqueios em ${formatDayMonth(day)}.`}
                >
                  {availabilityLoading ? (
                    <Text className="text-sm text-muted">
                      Atualizando a disponibilidade desta semana…
                    </Text>
                  ) : roomDayEntries.bookings.length === 0 &&
                    roomDayEntries.blocks.length === 0 ? (
                    <View className="flex-row items-center gap-2.5 rounded-2xl bg-primary-soft px-4 py-3">
                      <MaterialSymbol
                        name="event_available"
                        size={18}
                        color={colors.primary}
                      />
                      <Text className="text-sm font-medium text-foreground">
                        Sem reservas nem bloqueios neste dia.
                      </Text>
                    </View>
                  ) : (
                    <View className="gap-2">
                      {roomDayEntries.bookings.map((b) => (
                        <View
                          key={b.id}
                          className={
                            conflicts.some(
                              (c) => c.kind === "reserva" && c.startsAt === b.starts_at,
                            )
                              ? "rounded-2xl border-2 border-destructive"
                              : undefined
                          }
                        >
                          <BookingRow booking={b} showRoom={false} />
                          {b.id === booking?.id ? (
                            <Text className="px-4 pb-1 text-xs text-muted">
                              Esta é a reserva que você está editando.
                            </Text>
                          ) : null}
                        </View>
                      ))}
                      {roomDayEntries.blocks.map((b) => (
                        <View
                          key={b.id}
                          className={
                            conflicts.some(
                              (c) => c.kind === "bloqueio" && c.startsAt === b.starts_at,
                            )
                              ? "rounded-2xl border-2 border-destructive"
                              : undefined
                          }
                        >
                          <BlockRow block={b} showRoom={false} />
                        </View>
                      ))}
                    </View>
                  )}
                  {conflicts.length > 0 ? (
                    <View
                      accessibilityRole="alert"
                      className="mt-3 flex-row items-start gap-2.5 rounded-2xl bg-surface-muted p-4"
                    >
                      <MaterialSymbol name="warning" size={20} color={colors.destructive} />
                      <Text className="flex-1 text-sm leading-5 text-foreground">
                        Conflito: {minutesToLabel(startMin)}–{minutesToLabel(endMin)}{" "}
                        sobrepõe{" "}
                        {conflicts
                          .map(
                            (c) =>
                              `${c.kind === "reserva" ? `a reserva de ${c.label}` : "um bloqueio"} (${formatTimeRange(c.startsAt, c.endsAt)})`,
                          )
                          .join(" e ")}
                        . Escolha outro horário ou outra sala.
                      </Text>
                    </View>
                  ) : null}
                </Section>
              ) : null}

              {!isEdit ? (
                <Section title="Repetição">
                  <View className="flex-row items-center gap-3">
                    <MaterialSymbol name="repeat" size={22} color={colors.primary} />
                    <View className="flex-1">
                      <Text className="text-sm font-semibold text-foreground">
                        Repetir esta reserva
                      </Text>
                      <Text className="text-xs leading-4 text-muted">
                        Mesmo dia da semana e horário, toda semana ou a cada
                        duas semanas.
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel="Repetir esta reserva"
                      checked={repeat}
                      onCheckedChange={(checked) => {
                        setRepeat(checked);
                        if (checked && endsOn <= day) setEndsOn(addDays(day, 49));
                      }}
                    />
                  </View>
                  {repeat ? (
                    <View className="mt-4 gap-4">
                      <View>
                        <Text className="mb-1.5 text-xs font-medium text-muted">
                          Frequência
                        </Text>
                        <Select
                          value={frequency}
                          onValueChange={(value) =>
                            setFrequency(value as SeriesFrequency)
                          }
                        >
                          <SelectTrigger
                            accessibilityLabel="Frequência da repetição"
                            className="rounded-2xl"
                          >
                            <SelectValue placeholder="Escolha a frequência" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="semanal">Semanal (toda semana)</SelectItem>
                            <SelectItem value="quinzenal">
                              Quinzenal (a cada duas semanas)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </View>
                      <View>
                        <Text className="mb-1.5 text-xs font-medium text-muted">
                          Repetir até (inclusive)
                        </Text>
                        <DayStrip value={endsOn} onChange={setEndsOn} minDay={day} />
                        <Text className="mt-2 text-sm capitalize text-muted">
                          {formatDayLong(endsOn)}
                        </Text>
                      </View>
                      <View className="rounded-2xl bg-primary-soft p-4">
                        <Text className="text-sm leading-5 text-foreground">
                          {occurrenceCount > 0 ? (
                            <>
                              Serão{" "}
                              <Text className="font-bold">
                                {occurrenceCount}{" "}
                                {occurrenceCount === 1 ? "ocorrência" : "ocorrências"}
                              </Text>
                              , toda {formatWeekdayLong(day)},{" "}
                              {minutesToLabel(startMin)}–{minutesToLabel(endMin)}, de{" "}
                              {formatDayFull(day)} até {formatDayFull(endsOn)}. Se
                              alguma data estiver ocupada, ela fica de fora e você
                              vê a lista no final — nada é ocupado em silêncio.
                            </>
                          ) : (
                            "A data de término é anterior à data inicial. Ajuste as datas."
                          )}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </Section>
              ) : null}

              <Section title="Resumo">
                <SummaryRow
                  label="Modalidade"
                  value={selectedType?.name ?? "—"}
                />
                <SummaryRow label="Sala" value={selectedRoom?.name ?? "—"} />
                <SummaryRow
                  label="Profissional"
                  value={
                    selectedProfessional
                      ? `${selectedProfessional.display_name}${
                          selectedProfessional.id === profile?.id ? " (você)" : ""
                        }`
                      : effectiveProfessionalId === profile?.id
                        ? `${profile?.display_name ?? "Você"} (você)`
                        : "—"
                  }
                />
                <SummaryRow
                  label="Quando"
                  value={`${formatDayLong(day)}, ${minutesToLabel(startMin)}–${minutesToLabel(endMin)}`}
                />
                {!isEdit && repeat ? (
                  <SummaryRow
                    label="Repetição"
                    value={`${frequency === "semanal" ? "Semanal" : "Quinzenal"} até ${formatDayFull(endsOn)} · ${occurrenceCount} ${occurrenceCount === 1 ? "ocorrência" : "ocorrências"}`}
                  />
                ) : null}
              </Section>

              {formError ? (
                <View
                  accessibilityRole="alert"
                  className="flex-row items-start gap-2.5 rounded-3xl bg-surface p-4"
                >
                  <MaterialSymbol name="warning" size={20} color={colors.destructive} />
                  <Text className="flex-1 text-sm leading-5 text-foreground">
                    {formError}
                  </Text>
                </View>
              ) : null}

              {problem ? (
                <Text className="px-1 text-sm leading-5 text-muted">{problem}</Text>
              ) : null}

              <SlideButton
                label={
                  isEdit
                    ? "Deslize para salvar"
                    : repeat
                      ? "Deslize para reservar a série"
                      : "Deslize para reservar"
                }
                loadingLabel={isEdit ? "Salvando…" : "Reservando…"}
                successLabel={isEdit ? "Reserva atualizada" : "Reserva criada"}
                state={slideState}
                disabled={Boolean(problem) || submitting || !profile}
                onSlideComplete={() => void handleConfirm()}
              />
              <Button
                variant="outline"
                className="w-full"
                size="lg"
                disabled={submitting}
                onPress={() => router.back()}
              >
                Cancelar e voltar
              </Button>
            </>
          )}
        </View>
      </ScrollView>

      <SeriesResultSheet
        result={seriesResult}
        cancellingEmpty={cancellingEmptySeries}
        onClose={() => setSeriesResult(null)}
        onGoToAgenda={() => {
          const target = seriesResult?.created[0] ?? day;
          setSeriesResult(null);
          goToAgenda(target);
        }}
        onCancelEmpty={() => void handleCancelEmptySeries()}
      />
    </SafeAreaView>
  );
}

function Section({
  step,
  title,
  hint,
  children,
}: {
  step?: number;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View className="rounded-3xl bg-surface p-4">
      <View className="flex-row items-center gap-2.5">
        {step ? (
          <View className="h-6 w-6 items-center justify-center rounded-full bg-primary">
            <Text className="text-xs font-bold text-on-primary">{step}</Text>
          </View>
        ) : null}
        <Text className="flex-1 text-base font-bold text-foreground">{title}</Text>
      </View>
      {hint ? (
        <Text className="mt-1.5 text-xs leading-4 text-muted">{hint}</Text>
      ) : null}
      <View className="mt-3">{children}</View>
    </View>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-start justify-between gap-4 py-1.5">
      <Text className="text-sm text-muted">{label}</Text>
      <Text className="flex-1 text-right text-sm font-medium capitalize text-foreground">
        {value}
      </Text>
    </View>
  );
}

/** Faixa dos 7 dias da semana (segunda a domingo), igual à da agenda. Reusada nos bloqueios (fase 6). */
export function DayStrip({
  value,
  onChange,
  minDay,
}: {
  value: DayKey;
  onChange: (day: DayKey) => void;
  minDay?: DayKey;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const [weekStart, setWeekStart] = useState<DayKey>(() => startOfWeek(value));
  const today = todayKey();

  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setWeekStart(startOfWeek(value));
  }

  const week = weekDays(weekStart);
  return (
    <View>
      <View className="mb-2 flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Semana anterior"
          onPress={() => setWeekStart((w) => addDays(w, -7))}
          className="h-9 w-9 items-center justify-center rounded-full bg-surface-muted active:opacity-70"
        >
          <MaterialSymbol name="chevron_left" size={22} color={colors.foreground} />
        </Pressable>
        <Text className="text-sm font-semibold text-foreground">
          {formatDayMonth(week[0])} – {formatDayMonth(week[6])}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Próxima semana"
          onPress={() => setWeekStart((w) => addDays(w, 7))}
          className="h-9 w-9 items-center justify-center rounded-full bg-surface-muted active:opacity-70"
        >
          <MaterialSymbol name="chevron_right" size={22} color={colors.foreground} />
        </Pressable>
      </View>
      <View className="flex-row gap-1.5">
        {week.map((day) => {
          const selected = day === value;
          const isToday = day === today;
          const disabled = minDay ? day < minDay : false;
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityLabel={formatDayLong(day)}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => onChange(day)}
              className={`flex-1 items-center rounded-2xl py-2.5 ${
                selected
                  ? "bg-primary"
                  : isToday
                    ? "border border-primary bg-surface-muted"
                    : "bg-surface-muted"
              } ${disabled ? "opacity-35" : "active:opacity-70"}`}
            >
              <Text
                className={`text-[11px] font-medium capitalize ${
                  selected ? "text-on-primary" : "text-muted"
                }`}
              >
                {formatWeekdayShort(day)}
              </Text>
              <Text
                className={`mt-0.5 text-base font-bold ${
                  selected ? "text-on-primary" : "text-foreground"
                }`}
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {Number(day.slice(8, 10))}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Resultado honesto da série: criadas × datas que ficaram de fora. */
function SeriesResultSheet({
  result,
  cancellingEmpty,
  onClose,
  onGoToAgenda,
  onCancelEmpty,
}: {
  result: SeriesResult | null;
  cancellingEmpty: boolean;
  onClose: () => void;
  onGoToAgenda: () => void;
  onCancelEmpty: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const noneCreated = result !== null && result.createdCount === 0;
  return (
    <BottomSheet
      open={result !== null}
      onClose={onClose}
      accessibilityLabel="Resultado da série de reservas"
      labels={{ close: "Fechar", handle: "Alça da folha" }}
    >
      {result ? (
        <>
          <BottomSheetHeader
            title={
              noneCreated
                ? "Nenhuma ocorrência foi reservada"
                : "Série criada com datas de fora"
            }
            description={
              noneCreated
                ? "Todas as datas estavam ocupadas ou bloqueadas neste horário. Nada foi reservado."
                : `${result.createdCount} de ${result.createdCount + result.conflictCount} ocorrências foram reservadas. As datas abaixo ficaram de fora.`
            }
          />
          <BottomSheetScrollView contentContainerClassName="px-5 pb-8">
            {result.createdCount > 0 ? (
              <View className="flex-row items-start gap-2.5 rounded-2xl bg-primary-soft p-4">
                <MaterialSymbol
                  name="check_circle"
                  size={20}
                  color={colors.primary}
                  filled
                />
                <Text className="flex-1 text-sm leading-5 text-foreground">
                  Reservadas:{" "}
                  {result.created.map((d) => formatDayFull(d)).join(", ")}.
                </Text>
              </View>
            ) : null}
            <Text className="mb-2 mt-4 text-sm font-semibold text-foreground">
              Ficaram de fora por conflito
            </Text>
            <View className="gap-2">
              {result.conflicts.map((conflict) => (
                <View
                  key={conflict.date}
                  className="flex-row items-start gap-2.5 rounded-2xl bg-surface-muted px-4 py-3"
                >
                  <MaterialSymbol
                    name="event_busy"
                    size={18}
                    color={colors.accentStrong}
                  />
                  <View className="flex-1">
                    <Text className="text-sm font-semibold capitalize text-foreground">
                      {formatDayLong(conflict.date)} ({formatDayFull(conflict.date)})
                    </Text>
                    <Text className="mt-0.5 text-xs leading-4 text-muted">
                      {conflict.reason} Para essa data, reserve avulsa em outra
                      sala ou horário.
                    </Text>
                  </View>
                </View>
              ))}
            </View>
            <View className="mt-5 gap-2">
              {noneCreated ? (
                <>
                  <Button
                    size="lg"
                    disabled={cancellingEmpty}
                    onPress={onCancelEmpty}
                  >
                    {cancellingEmpty
                      ? "Cancelando…"
                      : "Cancelar a série vazia e voltar"}
                  </Button>
                  <Button variant="outline" size="lg" onPress={onClose}>
                    Ajustar horário ou sala e tentar de novo
                  </Button>
                  <Text className="px-1 text-xs leading-4 text-muted">
                    Se você tentar de novo sem cancelar, a série vazia continua
                    registrada (sem nenhuma reserva). Cancelar limpa esse
                    registro.
                  </Text>
                </>
              ) : (
                <>
                  <Button size="lg" onPress={onGoToAgenda}>
                    Ver na agenda
                  </Button>
                  <Button variant="ghost" size="lg" onPress={onClose}>
                    Fechar
                  </Button>
                </>
              )}
            </View>
          </BottomSheetScrollView>
        </>
      ) : null}
    </BottomSheet>
  );
}
