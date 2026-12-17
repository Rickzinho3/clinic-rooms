import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { invalidateAgendaCache } from "../../hooks/use-agenda-data";
import { useKeyboardHeight } from "../../hooks/use-keyboard-height";
import {
  createRoom,
  deleteRoom,
  traduzErroAdmin,
  updateRoom,
  type AdminRoom,
  type AdminRoomType,
} from "../../lib/admin";
import { useAppTheme } from "../../lib/theme-provider";
import { Chip, RoomDot } from "../agenda-ui";
import { Button } from "../button";
import { Checkbox } from "../checkbox";
import { Input } from "../input";
import { MaterialSymbol } from "../MaterialSymbol";
import { MorphingModal, MorphingModalHeader } from "../morphing-modal";
import { Screen } from "../Screen";
import { toast } from "../toast";
import {
  ConfirmSheet,
  FormError,
  FormSection,
  InfoCard,
  SwitchRow,
  useFocusedRef,
} from "./admin-ui";
import { SlideButton } from "../slide-button";

/**
 * Formulário de sala (fase 6): criar e editar, com modalidades compatíveis
 * em checkboxes BeUI. Sem modalidade ligada a sala não aparece para reserva
 * (a compatibilidade é a trava do banco) — por isso o aviso, sem fingir.
 * Excluir só sem reservas/séries; com histórico, o caminho é desativar.
 */

/** Cores oferecidas para identificar a sala na agenda (rooms.color). */
const ROOM_COLORS: { label: string; value: string | null }[] = [
  { label: "Sem cor", value: null },
  { label: "Verde-petróleo", value: "#0E7C6B" },
  { label: "Terracota", value: "#D96C4A" },
  { label: "Azul", value: "#3E6FB0" },
  { label: "Roxo", value: "#7A5EA8" },
  { label: "Rosa", value: "#C2547A" },
  { label: "Mostarda", value: "#B07E1E" },
];

type RoomStep = "dados" | "modalidades" | "resumo";

const STEP_ORDER: RoomStep[] = ["dados", "modalidades", "resumo"];
const STEP_TITLES: Record<RoomStep, string> = {
  dados: "Nome e cor",
  modalidades: "Detalhes e modalidades",
  resumo: "Resumo",
};

export function RoomForm({
  room,
  roomTypes,
  presentation = "page",
  onClose,
  onCreated,
}: {
  /** Presente = edição. */
  room?: AdminRoom;
  roomTypes: AdminRoomType[];
  /**
   * "modal" (1.5.0): Nova sala em etapas dentro do MorphingModal do
   * BeUI, igual à Nova reserva — cada etapa é uma view e o card morfa
   * a altura entre elas. Edição continua na página ("page").
   */
  presentation?: "page" | "modal";
  onClose?: () => void;
  /** Sucesso no modal: quem abriu atualiza a lista. */
  onCreated?: (roomId: string) => void;
}) {
  const router = useRouter();
  const focusedRef = useFocusedRef();
  const { colors } = useAppTheme();
  const isEdit = Boolean(room);

  const [name, setName] = useState(room?.name ?? "");
  const [description, setDescription] = useState(room?.description ?? "");
  const [capacity, setCapacity] = useState(
    room?.capacity ? String(room.capacity) : "",
  );
  const [color, setColor] = useState<string | null>(room?.color ?? null);
  const [isActive, setIsActive] = useState(room?.is_active ?? true);
  const [typeIds, setTypeIds] = useState<string[]>(
    room?.roomTypes.map((t) => t.id) ?? [],
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inModal = presentation === "modal" && !room;
  const [step, setStep] = useState<RoomStep>("dados");
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const [formError, setFormError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [capacityError, setCapacityError] = useState<string | null>(null);

  const canDelete =
    isEdit &&
    room !== undefined &&
    room.totalBookings === 0 &&
    room.totalSeries === 0;
  const activeTypeCount = roomTypes.filter(
    (t) => t.is_active && typeIds.includes(t.id),
  ).length;

  function toggleType(typeId: string, checked: boolean) {
    setTypeIds((current) =>
      checked ? [...current, typeId] : current.filter((id) => id !== typeId),
    );
  }

  function nameProblem(): string | null {
    const trimmedName = name.trim();
    if (!trimmedName) return "Dê um nome para a sala, ex.: Sala 1.";
    if (trimmedName.length > 80) return "Use no máximo 80 caracteres.";
    return null;
  }

  function capacityProblem(): string | null {
    if (!capacity.trim()) return null;
    const parsed = Number(capacity.trim());
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 999) {
      return "Capacidade é um número de pessoas, ex.: 4. Ou deixe vazio.";
    }
    return null;
  }

  // Validação por etapa do modal: só trava o "Continuar" pelo que
  // aquela etapa decide; modalidade é opcional, como sempre foi.
  const stepProblem: string | null =
    step === "dados"
      ? nameProblem()
      : step === "modalidades"
        ? capacityProblem()
        : null;
  const stepIndex = STEP_ORDER.indexOf(step);
  function goStep(next: RoomStep) {
    setFormError(null);
    setStep(next);
  }

  async function onSave() {
    if (saving || deleting) return;
    const trimmedName = name.trim();
    const invalidName = nameProblem();
    if (invalidName) {
      setNameError(invalidName);
      if (inModal) setStep("dados");
      return;
    }
    setNameError(null);

    const invalidCapacity = capacityProblem();
    if (invalidCapacity) {
      setCapacityError(invalidCapacity);
      if (inModal) setStep("modalidades");
      return;
    }
    const capacityValue = capacity.trim() ? Number(capacity.trim()) : null;
    setCapacityError(null);
    setFormError(null);
    setSaving(true);
    try {
      const input = {
        name: trimmedName,
        description: description.trim() ? description.trim() : null,
        capacity: capacityValue,
        color,
        isActive,
        roomTypeIds: typeIds,
      };
      let createdId: string | null = null;
      if (isEdit && room) {
        await updateRoom(
          room.id,
          input,
          room.roomTypes.map((t) => t.id),
        );
      } else {
        createdId = (await createRoom(input)).id;
      }
      invalidateAgendaCache();
      toast(isEdit ? "Sala atualizada" : "Sala cadastrada", {
        status: "success",
        description:
          typeIds.length === 0
            ? `${trimmedName} foi salva sem modalidades — ela ainda não aparece para reserva.`
            : `${trimmedName} · ${typeIds.length} ${typeIds.length === 1 ? "modalidade ligada" : "modalidades ligadas"}.`,
      });
      if (inModal && createdId) {
        onCreated?.(createdId);
        onClose?.();
      } else if (focusedRef.current) {
        router.back();
      }
    } catch (err) {
      const message = traduzErroAdmin(err, "sala");
      setFormError(message);
      toast("Não foi possível salvar a sala", {
        status: "error",
        description: message,
      });
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!room || deleting) return;
    setDeleting(true);
    try {
      await deleteRoom(room.id);
      invalidateAgendaCache();
      setConfirmDelete(false);
      toast("Sala excluída", {
        status: "success",
        description: `${room.name} saiu do cadastro.`,
      });
      if (focusedRef.current) router.back();
    } catch (err) {
      const message = traduzErroAdmin(err, "sala");
      setConfirmDelete(false);
      setFormError(message);
      toast("Não foi possível excluir a sala", {
        status: "error",
        description: message,
      });
    } finally {
      setDeleting(false);
    }
  }

  const nameField = (
    <Input
      label="Nome da sala"
      value={name}
      onChangeText={setName}
      placeholder="Ex.: Sala 1, Sala lúdica…"
      autoCapitalize="words"
      error={nameError ?? undefined}
      reserveErrorLine
      leftIcon={({ size, color: iconColor }) => (
        <MaterialSymbol name="meeting_room" size={size} color={iconColor} />
      )}
    />
  );

  const detailsFields = (
    <View className="gap-3">
      <Input
        label="Descrição (opcional)"
        value={description}
        onChangeText={setDescription}
        placeholder="Ex.: Sala com brinquedos e tapete"
        autoCapitalize="sentences"
        multiline
      />
      <Input
        label="Capacidade (opcional)"
        value={capacity}
        onChangeText={setCapacity}
        placeholder="Ex.: 4"
        keyboardType="number-pad"
        error={capacityError ?? undefined}
        reserveErrorLine
        leftIcon={({ size, color: iconColor }) => (
          <MaterialSymbol name="group" size={size} color={iconColor} />
        )}
      />
    </View>
  );

  const colorField = (
    <View>
      <View className="mb-2 mt-4 flex-row items-center gap-2">
        <MaterialSymbol name="palette" size={18} color={colors.primary} />
        <Text className="text-sm font-medium text-foreground">
          Cor na agenda
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-2">
        {ROOM_COLORS.map((option) => {
          const selected = color === option.value;
          return (
            <Pressable
              key={option.label}
              accessibilityRole="button"
              accessibilityLabel={`Cor ${option.label}`}
              accessibilityState={{ selected }}
              onPress={() => setColor(option.value)}
              className={`flex-row items-center gap-2 rounded-full px-3 py-2 ${
                selected
                  ? "border-2 border-primary bg-primary-soft"
                  : "border-2 border-transparent bg-surface-muted"
              } active:opacity-70`}
            >
              <RoomDot color={option.value} />
              <Text className="text-xs font-medium text-foreground">
                {option.label}
              </Text>
              {selected ? (
                <MaterialSymbol
                  name="check_circle"
                  size={16}
                  color={colors.primary}
                  filled
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const activeField = (
    <View>
      <View className="mt-5">
        <SwitchRow
          icon="door_open"
          title="Sala ativa"
          description="Sala inativa some da agenda e não aceita novas reservas. As reservas já feitas continuam registradas."
          checked={isActive}
          onCheckedChange={setIsActive}
        />
      </View>
      {isEdit && room && !isActive && room.futureBookings > 0 ? (
        <View className="mt-4">
          <InfoCard icon="warning">
            Esta sala tem {room.futureBookings}{" "}
            {room.futureBookings === 1
              ? "reserva confirmada futura"
              : "reservas confirmadas futuras"}
            . Desativar não cancela nenhuma — cancele ou troque as reservas na
            Agenda, se for o caso.
          </InfoCard>
        </View>
      ) : null}
    </View>
  );

  const typesSection = (
    <FormSection
      title="Modalidades atendidas"
      hint="Só dá para reservar esta sala nas modalidades ligadas aqui. É a trava de compatibilidade do banco."
    >
      {roomTypes.length === 0 ? (
        <Text className="text-sm leading-5 text-muted">
          Nenhuma modalidade cadastrada ainda. Cadastre em Administração →
          Modalidades e volte para ligar nesta sala.
        </Text>
      ) : (
        <View className="gap-1">
          {roomTypes.map((type) => (
            <View
              key={type.id}
              className="flex-row items-center gap-2 rounded-2xl bg-surface-muted px-3 py-2.5"
            >
              <View className="flex-1">
                <Checkbox
                  label={type.name}
                  description={
                    type.is_active
                      ? (type.description ?? undefined)
                      : "Modalidade inativa — não aceita novas reservas."
                  }
                  checked={typeIds.includes(type.id)}
                  onCheckedChange={(checked) => toggleType(type.id, checked)}
                />
              </View>
              {!type.is_active ? <Chip label="Inativa" soft={false} /> : null}
            </View>
          ))}
        </View>
      )}
      {typeIds.length === 0 ? (
        <View className="mt-4">
          <InfoCard icon="warning">
            Sem nenhuma modalidade ligada, esta sala não aparece para reserva.
            Ligue pelo menos uma para ela entrar na agenda de reservas.
          </InfoCard>
        </View>
      ) : activeTypeCount === 0 ? (
        <View className="mt-4">
          <InfoCard icon="warning">
            As modalidades ligadas estão inativas, então a sala ainda não aceita
            reservas. Ative uma modalidade em Administração → Modalidades.
          </InfoCard>
        </View>
      ) : null}
    </FormSection>
  );

  const selectedTypeNames = roomTypes
    .filter((t) => typeIds.includes(t.id))
    .map((t) => (t.is_active ? t.name : `${t.name} (inativa)`));
  const colorLabel =
    ROOM_COLORS.find((option) => option.value === color)?.label ?? "Sem cor";

  const summarySection = (
    <FormSection title="Resumo da sala">
      <View className="flex-row items-center gap-2.5">
        <RoomDot color={color} />
        <Text className="flex-1 text-base font-semibold text-foreground">
          {name.trim() || "Nova sala"}
        </Text>
        <Chip label={isActive ? "Ativa" : "Inativa"} soft={isActive ? true : false} />
      </View>
      <Text className="mt-3 text-sm leading-5 text-muted">
        <Text className="font-extrabold">Cor na agenda</Text>: <Text style={{ color: color }}>{colorLabel}</Text>
        {"\n"}
        {description.trim() ? <><Text className="font-extrabold">Descrição</Text>: {description.trim()}</> : "Sem descrição"}
        {"\n"}
        {capacity.trim()
          ? <><Text className="font-extrabold">Capacidade</Text>: {`${capacity.trim()} ${capacity.trim() === "1" ? "pessoa" : "pessoas"}`}</>
          : "não informada"}
        {"\n"}
        {selectedTypeNames.length > 0
          ? <><Text className="font-extrabold">Modalidade</Text>: {`${selectedTypeNames.join(" · ")}`}</>
          : "modalidade ligada"}
      </Text>
      {typeIds.length === 0 ? (
        <View className="mt-4">
          <InfoCard icon="warning">
            Sem nenhuma modalidade ligada, esta sala não aparece para reserva.
            Ligue pelo menos uma para ela entrar na agenda de reservas.
          </InfoCard>
        </View>
      ) : activeTypeCount === 0 ? (
        <View className="mt-4">
          <InfoCard icon="warning">
            As modalidades ligadas estão inativas, então a sala ainda não aceita
            reservas. Ative uma modalidade em Administração → Modalidades.
          </InfoCard>
        </View>
      ) : null}
    </FormSection>
  );

  const formBody = inModal ? (
    <View className="gap-5">
      {step === "dados" ? (
        <FormSection title="Nome e cor">
          {nameField}
          {colorField}
        </FormSection>
      ) : step === "modalidades" ? (
        <>
          <FormSection title="Detalhes">
            {detailsFields}
            {activeField}
          </FormSection>
          {typesSection}
        </>
      ) : (
        <>
          {summarySection}
          <FormError message={formError} />
          {/* <Button
            size="lg"
            className="w-full"
            disabled={saving}
            onPress={() => void onSave()}
          >
            {saving ? "Salvando…" : "Cadastrar sala"}
          </Button> */}
          <SlideButton label="Deslize para cadastrar" onSlideComplete={() => void onSave()}/>
        </>
      )}
    </View>
  ) : null;

  if (inModal) {
    return (
      <MorphingModal
        view={step}
        onClose={() => onClose?.()}
        onBack={
          stepIndex > 0 ? () => goStep(STEP_ORDER[stepIndex - 1]) : undefined
        }
        bottomInset={insets.bottom}
        dragHandleOnly
        accessibilityLabel="Nova sala"
      >
        <View>
          <MorphingModalHeader
            title="Nova sala"
            // onBack={
            //   stepIndex > 0
            //     ? () => goStep(STEP_ORDER[stepIndex - 1])
            //     : undefined
            // }
          />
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
            {formBody}
          </ScrollView>
          {step !== "resumo" ? (
            <View className="mt-4 gap-2">
              {stepProblem ? (
                <Text
                  accessibilityRole="alert"
                  className="px-1 text-sm leading-5 text-muted"
                >
                  {stepProblem}
                </Text>
              ) : null}
              <Button
                size="lg"
                className="w-full"
                disabled={Boolean(stepProblem) || saving}
                onPress={() => {
                  if (step === "dados") setNameError(nameProblem());
                  if (step === "modalidades")
                    setCapacityError(capacityProblem());
                  goStep(STEP_ORDER[stepIndex + 1]);
                }}
              >
                Continuar
              </Button>
              {stepIndex > 0 ? (
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full"
                  disabled={saving}
                  onPress={() => goStep(STEP_ORDER[stepIndex - 1])}
                >
                  Voltar
                </Button>
              ) : null}
            </View>
          ) : (
            <Button
              variant="outline"
              size="lg"
              className="mt-4 w-full"
              disabled={saving}
              onPress={() => goStep("modalidades")}
            >
              Voltar
            </Button>
          )}
        </View>
      </MorphingModal>
    );
  }

  return (
    <Screen
      title={isEdit ? "Editar sala" : "Nova sala"}
      subtitle={
        isEdit
          ? "Nome, modalidades e status."
          : "Cadastre e ligue as modalidades."
      }
      onBack={saving || deleting ? undefined : () => router.back()}
    >
      <FormSection title="Dados da sala">
        <View className="gap-3">{nameField}</View>
        <View className="mt-3">{detailsFields}</View>
        {colorField}
        {activeField}
      </FormSection>

      {typesSection}

      <FormError message={formError} />

      <Button
        size="lg"
        className="w-full"
        disabled={saving || deleting}
        onPress={() => void onSave()}
      >
        {saving ? "Salvando…" : isEdit ? "Salvar alterações" : "Cadastrar sala"}
      </Button>
      <Button
        variant="ghost"
        size="lg"
        className="w-full"
        disabled={saving || deleting}
        onPress={() => router.back()}
      >
        Cancelar e voltar
      </Button>

      {isEdit && room ? (
        <FormSection title="Excluir sala">
          {canDelete ? (
            <>
              <Text className="text-sm leading-5 text-muted">
                Esta sala nunca teve reserva nem série, então pode ser excluída
                de vez. Os bloqueios dela, se houver, somem junto.
              </Text>
              <View className="mt-4">
                <Button
                  variant="destructive"
                  size="lg"
                  className="w-full"
                  disabled={saving || deleting}
                  onPress={() => setConfirmDelete(true)}
                >
                  Excluir sala
                </Button>
              </View>
            </>
          ) : (
            <Text className="text-sm leading-5 text-muted">
              Esta sala já tem{" "}
              {room.totalBookings > 0
                ? `${room.totalBookings} ${room.totalBookings === 1 ? "reserva" : "reservas"}`
                : ""}
              {room.totalBookings > 0 && room.totalSeries > 0 ? " e " : ""}
              {room.totalSeries > 0
                ? `${room.totalSeries} ${room.totalSeries === 1 ? "série recorrente" : "séries recorrentes"}`
                : ""}{" "}
              no histórico, então não pode ser excluída — o registro precisa
              ficar. Para tirar a sala de uso, desative acima: ela some da
              agenda e para de aceitar reservas.
            </Text>
          )}
        </FormSection>
      ) : null}

      <ConfirmSheet
        open={confirmDelete}
        title={room ? `Excluir ${room.name}?` : "Excluir sala?"}
        description="A sala sai do cadastro de vez, junto com os bloqueios dela. Isso não tem volta — se a ideia é só tirar de uso por um tempo, volte e desative a sala."
        confirmLabel="Excluir sala de vez"
        busyLabel="Excluindo…"
        busy={deleting}
        onConfirm={() => void onDelete()}
        onClose={() => setConfirmDelete(false)}
      />
    </Screen>
  );
}
