import { Color, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { invalidateAgendaCache } from "../../hooks/use-agenda-data";
import { useKeyboardHeight } from "../../hooks/use-keyboard-height";
import {
  createBlock,
  traduzErroAdmin,
  type AdminRoom,
} from "../../lib/admin";
import {
  addDays,
  formatDayLong,
  formatDayMonth,
  instantForLocal,
  todayKey,
  type DayKey,
} from "../../lib/dates";
import { useAppTheme } from "../../lib/theme-provider";
import type { Profile } from "../../lib/types";
import { DayStrip, labelToMinutes, minutesToLabel, timeOptions } from "../booking-form";
import { Button } from "../button";
import { EmptyState } from "../EmptyState";
import { Input } from "../input";
import { MaterialSymbol } from "../MaterialSymbol";
import { MorphingModal, MorphingModalHeader } from "../morphing-modal";
import { SlideButton } from "../slide-button";
import { Screen } from "../Screen";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../select";
import { toast } from "../toast";
import { WheelPicker } from "../wheel-picker";
import { FormError, FormSection, InfoCard, useFocusedRef } from "./admin-ui";
import { NewRoomModal } from "./new-room-modal";
import { Divider } from "../divider/Divider";

/**
 * Novo bloqueio (fase 6): sala, período (dia inicial/final + rodas de
 * horário, mesma grade de 10 min da reserva) e motivo. Bloqueio não
 * atropela reserva confirmada — o banco barra e o erro volta traduzido,
 * sem perder o preenchimento. O bloqueio aparece na agenda na hora.
 */
type BlockStep = "sala" | "periodo" | "resumo";
const STEP_ORDER: BlockStep[] = ["sala", "periodo", "resumo"];
const STEP_TITLES: Record<BlockStep, string> = {
  sala: "Sala",
  periodo: "Período",
  resumo: "Motivo e resumo",
};

export function BlockForm({
  rooms,
  currentUser,
  onRoomCreated,
  presentation = "page",
  initialRoomId,
  onClose,
  onCreated,
}: {
  rooms: AdminRoom[];
  currentUser: Profile;
  /** Sala criada pelo modal: a tela recarrega a lista de salas. */
  onRoomCreated?: () => void;
  /** "modal" (1.6.0): Novo bloqueio em etapas no MorphingModal. */
  presentation?: "page" | "modal";
  /** Sala pré-selecionada ao abrir pelo contexto de uma sala. */
  initialRoomId?: string;
  onClose?: () => void;
  onCreated?: () => void;
}) {
  const inModal = presentation === "modal";
  const [step, setStep] = useState<BlockStep>("sala");
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const router = useRouter();
  const { colors } = useAppTheme();
  const focusedRef = useFocusedRef();
  const today = todayKey();

  const activeRooms = useMemo(
    () => rooms.filter((room) => room.is_active),
    [rooms],
  );
  const [roomId, setRoomId] = useState(
    initialRoomId && rooms.some((room) => room.id === initialRoomId)
      ? initialRoomId
      : (activeRooms[0]?.id ?? ""),
  );
  const [startDay, setStartDay] = useState<DayKey>(today);
  const [endDay, setEndDay] = useState<DayKey>(today);
  const [startMin, setStartMin] = useState(8 * 60);
  const [endMin, setEndMin] = useState(18 * 60);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const options = useMemo(() => timeOptions([]), []);
  const selectedRoom = rooms.find((room) => room.id === roomId);
  const startsAt = instantForLocal(
    startDay,
    Math.floor(startMin / 60),
    startMin % 60,
  );
  const endsAt = instantForLocal(endDay, Math.floor(endMin / 60), endMin % 60);

  const problem: string | null = (() => {
    if (!roomId) return "Escolha a sala para bloquear.";
    if (endsAt.getTime() <= startsAt.getTime())
      return "O fim do bloqueio precisa ser depois do início. Confira dias e horários.";
    if (endsAt.getTime() <= nowMs)
      return "Este período já passou. Escolha um período atual ou futuro.";
    return null;
  })();

  const stepProblem: string | null =
    step === "sala"
      ? roomId
        ? null
        : "Escolha a sala para bloquear."
      : step === "periodo"
        ? problem
        : null;
  const stepIndex = STEP_ORDER.indexOf(step);
  function goStep(next: BlockStep) {
    setFormError(null);
    setStep(next);
  }

  async function onSave() {
    if (saving || problem) return;
    setFormError(null);
    setSaving(true);
    // Início já passado (ex.: bloquear o resto de hoje às 15h com o padrão
    // 08:00–18:00): o bloqueio nasce agora, como o aviso na tela promete —
    // senão o banco barra por reserva confirmada de mais cedo, já passada.
    const effectiveStartsAt =
      startsAt.getTime() < nowMs ? new Date(nowMs) : startsAt;
    try {
      await createBlock(
        {
          roomId,
          startsAt: effectiveStartsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          reason: reason.trim() ? reason.trim() : null,
        },
        currentUser.id,
      );
      invalidateAgendaCache();
      toast("Bloqueio criado", {
        status: "success",
        description: `${selectedRoom?.name ?? "Sala"} · ${formatDayMonth(startDay)} ${minutesToLabel(startMin)} até ${formatDayMonth(endDay)} ${minutesToLabel(endMin)}.`,
      });
      if (inModal) {
        onCreated?.();
        onClose?.();
      } else if (focusedRef.current) router.back();
    } catch (err) {
      const message = traduzErroAdmin(err, "bloqueio");
      setFormError(message);
      toast("Não foi possível criar o bloqueio", {
        status: "error",
        description: message,
      });
    } finally {
      setSaving(false);
    }
  }

  const emptyRooms = (
    <View className="gap-4">

      <EmptyState
        icon="door_open"
        title="Nenhuma sala cadastrada ainda"
        description="Cadastre as salas primeiro."
        phase="Cadastro pela administração"
      />
      <Button size="lg" className="w-full" onPress={() => setNewRoomOpen(true)}>
        Cadastrar a primeira sala
      </Button>
    </View>
  );
  const roomSection = (
<FormSection title="Sala">
  <Select value={roomId} onValueChange={setRoomId}>
    <SelectTrigger accessibilityLabel="Sala" className="rounded-2xl">
      <SelectValue placeholder="Escolha a sala" />
    </SelectTrigger>
    <SelectContent>
      {rooms.map((room) => {
        // Rótulo em string única + label: sem isso o Select
        // mostra o ID no campo quando a sala é inativa
        // (mesmo bug corrigido na reserva, 1.2.0).
        const label = `${room.name}${room.is_active ? "" : " (inativa)"}`;
        return (
          <SelectItem key={room.id} value={room.id} label={label}>
            {label}
          </SelectItem>
        );
      })}
    </SelectContent>
  </Select>
  {selectedRoom && !selectedRoom.is_active ? (
    <Text className="mt-2 text-sm leading-5 text-muted">
      Esta sala está inativa e já não aceita reservas. O bloqueio
      mesmo assim fica registrado para quando ela voltar.
    </Text>
  ) : null}
</FormSection>
  );
  const periodSection = (
<FormSection
  title="Período"
  // hint="Pode atravessar dias. Horário de 10 em 10 minutos."
>
  <Text className="mb-1.5 text-md font-medium text-muted">
    Dia inicial
  </Text>
  <View className="border border-border border-dashed p-2 rounded-2xl">
    <DayStrip
      value={startDay}
      minDay={today}
      onChange={(day) => {
        setStartDay(day);
        if (endDay < day) setEndDay(day);
      }}
    />
    <Text className="mt-4 text-md mx-auto capitalize text-foreground border border-border rounded-full px-2 py-0.5">
      {formatDayLong(startDay)}
      {startDay === today ? " · hoje" : ""}
    </Text>
  </View>

  <Text className="mb-1.5 mt-5 text-md font-medium text-muted">
    Dia final
  </Text>
  <View className="border border-border border-dashed p-2 rounded-2xl">
    <DayStrip
      value={endDay}
      minDay={startDay}
      onChange={(day) => setEndDay(day < startDay ? startDay : day)}
    />
    <Text className="mt-4 text-md mx-auto capitalize text-foreground border border-border rounded-full px-2 py-0.5">
      {formatDayLong(endDay)}
    </Text>
  </View>

  <View className="mt-5 flex-column gap-3 border border-border border-dashed p-2 rounded-2xl">
    <View className="flex-row gap-1">
      <View className="flex-1">
        <Text className="mb-1 text-center text-xs font-medium text-muted">
          Início
        </Text>
        <WheelPicker
          accessibilityLabel="Horário de início do bloqueio"
          options={options}
          value={minutesToLabel(startMin)}
          visibleCount={5}
          itemHeight={36}
          onValueChange={(value) => setStartMin(labelToMinutes(value))}
        />
      </View>
      <View className="flex-1">
        <Text className="mb-1 text-center text-xs font-medium text-muted">
          Fim
        </Text>
        <WheelPicker
          accessibilityLabel="Horário de fim do bloqueio"
          options={options}
          value={minutesToLabel(endMin)}
          visibleCount={5}
          itemHeight={36}
          onValueChange={(value) => setEndMin(labelToMinutes(value))}
        />
      </View>
    </View>
  <Text
    className="mt-4 text-center text-sm font-medium text-foreground border border-border rounded-full px-2 py-0.5"
    style={{ fontVariant: ["tabular-nums"] }}
  >
    {formatDayMonth(startDay)} {minutesToLabel(startMin)} até{" "}
    {formatDayMonth(endDay)} {minutesToLabel(endMin)}
  </Text>
  </View>
  {startDay === today && startsAt.getTime() < nowMs ? (
    <View className="flex-row items-center gap-2 my-4 text-center border border-destructive border-dashed rounded-2xl p-2">
      <MaterialSymbol name="info" color={colors.destructive}/>
      <Text className="flex-1 text-xs leading-4 text-destructive text-justify">
        Se o início for hoje, o bloqueio vale a partir de agora
        até o fim escolhido.
      </Text>
    </View>
  ) : null}
  <Divider />
  <View className="mt-4 flex-row gap-2">
    <View className="flex-1">
      <Button
        variant="outline"
        size="lg"
        className="w-full"
        onPress={() => {
          setStartMin(0);
          setEndDay(addDays(startDay, 1));
          setEndMin(0);
        }}
      >
        Dia inteiro
      </Button>
    </View>
    <View className="flex-1">
      <Button
        variant="outline"
        size="lg"
        className="w-full border-dashed"
        onPress={() => {
          setStartMin(8 * 60);
          setEndMin(18 * 60);
        }}
      >
        08:00 – 18:00
      </Button>
    </View>
  </View>
</FormSection>
  );
  const reasonSection = (
<FormSection title="Motivo">
  <Input
    label="Motivo (opcional)"
    value={reason}
    onChangeText={setReason}
    placeholder="Ex.: Manutenção do ar-condicionado"
    autoCapitalize="sentences"
    multiline
    leftIcon={({ size, color }) => (
      <MaterialSymbol name="block" size={size} color={color} />
    )}
  />
  <Text className="mt-2 text-xs leading-4 text-muted">
    O motivo aparece na agenda para todas as profissionais. Não
    escreva nada de paciente aqui.
  </Text>
</FormSection>
  );
  const infoCard = (
<InfoCard icon="info">
  Se já houver reserva confirmada nesta sala no período, o bloqueio
  não entra — cancele ou troque a reserva antes, na Agenda.
</InfoCard>
  );
  const newRoomModal = (
    <NewRoomModal
      open={newRoomOpen}
      onClose={() => setNewRoomOpen(false)}
      onCreated={(createdRoomId) => {
        setRoomId(createdRoomId);
        onRoomCreated?.();
      }}
    />
  );

  if (inModal) {
    return (
      <>
        <MorphingModal
          view={rooms.length === 0 ? "sem-sala" : step}
          onClose={() => onClose?.()}
          onBack={rooms.length > 0 && stepIndex > 0 ? () => goStep(STEP_ORDER[stepIndex - 1]) : undefined}
          bottomInset={insets.bottom}
          dragHandleOnly
          accessibilityLabel="Novo bloqueio"
        >
          <View>
            <MorphingModalHeader title="Novo bloqueio" />
            {rooms.length === 0 ? (
              emptyRooms
            ) : (
              <>
                <Text className="-mt-2 mb-4 px-1 text-sm text-muted">
                  Etapa {stepIndex + 1} de {STEP_ORDER.length} · {STEP_TITLES[step]}
                </Text>
                <ScrollView
                  style={{
                maxHeight: Math.max(
                  160,
                  Math.min(
                    Math.round(windowHeight * 0.62),
                    windowHeight - keyboardHeight - 280,
                  ),
                ),
              }}
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  <View className="gap-5">
                    {step === "sala" ? (
                      roomSection
                    ) : step === "periodo" ? (
                      periodSection
                    ) : (
                      <>
                        {reasonSection}
                        <FormSection title="Resumo">
                          <Text className="text-base font-semibold text-foreground">
                            {selectedRoom?.name ?? "Sala"} bloqueada
                          </Text>
                          <Text className="mt-2 text-sm leading-5 text-muted">
                            {formatDayMonth(startDay)} {minutesToLabel(startMin)} até
                            {" "}{formatDayMonth(endDay)} {minutesToLabel(endMin)}
                            {reason.trim() ? `\n${reason.trim()}` : ""}
                          </Text>
                        </FormSection>
                        {infoCard}
                        <FormError message={formError} />
                        {problem ? (
                          <Text className="px-1 text-sm leading-5 text-muted">{problem}</Text>
                        ) : null}
                        <SlideButton
                          label="Deslize para bloquear"
                          onSlideComplete={() => void onSave()}
                        />
                      </>
                    )}
                  </View>
                </ScrollView>
                {step !== "resumo" ? (
                  <View className="mt-4 gap-2">
                    {stepProblem ? (
                      <Text accessibilityRole="alert" className="px-1 text-sm leading-5 text-muted">
                        {stepProblem}
                      </Text>
                    ) : null}
                    <Button
                      size="lg"
                      className="w-full"
                      disabled={Boolean(stepProblem) || saving}
                      onPress={() => goStep(STEP_ORDER[stepIndex + 1])}
                    >
                      Continuar
                    </Button>
                    {stepIndex > 0 ? (
                      <Button variant="outline" size="lg" className="w-full" disabled={saving} onPress={() => goStep(STEP_ORDER[stepIndex - 1])}>
                        Voltar
                      </Button>
                    ) : null}
                  </View>
                ) : (
                  <Button variant="outline" size="lg" className="mt-4 w-full" disabled={saving} onPress={() => goStep("periodo")}>
                    Voltar
                  </Button>
                )}
              </>
            )}
          </View>
        </MorphingModal>
        {newRoomModal}
      </>
    );
  }

  return (
    <Screen
      title="Novo bloqueio"
      // subtitle="A sala sai da agenda no período."
      onBack={saving ? undefined : () => router.back()}
    >
      {rooms.length === 0 ? (
        <>
          <EmptyState
            icon="door_open"
            title="Nenhuma sala cadastrada ainda"
            description="Cadastre as salas primeiro."
            phase="Cadastro pela administração"
          />
          <Button
            size="lg"
            className="w-full"
            onPress={() => setNewRoomOpen(true)}
          >
            Cadastrar a primeira sala
          </Button>
        </>
      ) : (
        <>
          {roomSection}
          {periodSection}
          {reasonSection}
          {infoCard}
          <FormError message={formError} />
          {problem ? (
            <Text className="px-1 text-sm leading-5 text-muted">{problem}</Text>
          ) : null}

          <Button
            size="lg"
            className="w-full"
            disabled={saving || Boolean(problem)}
            onPress={() => void onSave()}
          >
            {saving ? "Bloqueando…" : "Criar bloqueio"}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="w-full"
            disabled={saving}
            onPress={() => router.back()}
          >
            Cancelar e voltar
          </Button>
        </>
      )}
      {newRoomModal}
    </Screen>
  );
}
