import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { invalidateAgendaCache } from "../../hooks/use-agenda-data";
import { useKeyboardHeight } from "../../hooks/use-keyboard-height";
import {
  createRoomType,
  deleteRoomType,
  traduzErroAdmin,
  updateRoomType,
  type AdminRoomType,
} from "../../lib/admin";
import { Button } from "../button";
import { Input } from "../input";
import { MaterialSymbol } from "../MaterialSymbol";
import { MorphingModal, MorphingModalHeader } from "../morphing-modal";
import { SlideButton } from "../slide-button";
import { Screen } from "../Screen";
import { toast } from "../toast";
import { ConfirmSheet, FormError, FormSection, InfoCard, SwitchRow, useFocusedRef } from "./admin-ui";

/**
 * Formulário de modalidade (fase 6): nome, descrição e ativa/inativa.
 * Excluir só sem reservas/séries; com histórico, desativar preserva o
 * registro e tira a modalidade das novas reservas.
 */
type RoomTypeStep = "nome" | "detalhes" | "resumo";
const STEP_ORDER: RoomTypeStep[] = ["nome", "detalhes", "resumo"];
const STEP_TITLES: Record<RoomTypeStep, string> = {
  nome: "Nome da modalidade",
  detalhes: "Descrição e status",
  resumo: "Resumo",
};

export function RoomTypeForm({
  roomType,
  nextSortOrder,
  presentation = "page",
  onClose,
  onCreated,
}: {
  /** Presente = edição. */
  roomType?: AdminRoomType;
  /** sort_order da próxima modalidade (só na criação). */
  nextSortOrder: number;
  /** "modal" (1.6.0): Nova modalidade em etapas no MorphingModal. */
  presentation?: "page" | "modal";
  onClose?: () => void;
  onCreated?: () => void;
}) {
  const inModal = presentation === "modal" && !roomType;
  const [step, setStep] = useState<RoomTypeStep>("nome");
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const router = useRouter();
  const focusedRef = useFocusedRef();
  const isEdit = Boolean(roomType);

  const [name, setName] = useState(roomType?.name ?? "");
  const [description, setDescription] = useState(roomType?.description ?? "");
  const [isActive, setIsActive] = useState(roomType?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const canDelete =
    isEdit &&
    roomType !== undefined &&
    roomType.totalBookings === 0 &&
    roomType.totalSeries === 0;

  function nameProblem(): string | null {
    const trimmedName = name.trim();
    if (!trimmedName) return "Dê um nome para a modalidade, ex.: Convencional.";
    if (trimmedName.length > 80) return "Use no máximo 80 caracteres.";
    return null;
  }
  const stepProblem: string | null = step === "nome" ? nameProblem() : null;
  const stepIndex = STEP_ORDER.indexOf(step);
  function goStep(next: RoomTypeStep) {
    setFormError(null);
    setStep(next);
  }

  async function onSave() {
    if (saving || deleting) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Dê um nome para a modalidade, ex.: Convencional.");
      return;
    }
    if (trimmedName.length > 80) {
      setNameError("Use no máximo 80 caracteres.");
      return;
    }
    setNameError(null);
    setFormError(null);
    setSaving(true);
    try {
      const input = {
        name: trimmedName,
        description: description.trim() ? description.trim() : null,
        isActive,
      };
      if (isEdit && roomType) {
        await updateRoomType(roomType.id, input);
      } else {
        await createRoomType(input, nextSortOrder);
      }
      invalidateAgendaCache();
      toast(isEdit ? "Modalidade atualizada" : "Modalidade cadastrada", {
        status: "success",
        description: isEdit
          ? trimmedName
          : `${trimmedName} — agora ligue esta modalidade nas salas que a atendem.`,
      });
      if (inModal) {
        onCreated?.();
        onClose?.();
      } else if (focusedRef.current) router.back();
    } catch (err) {
      const message = traduzErroAdmin(err, "modalidade");
      setFormError(message);
      toast("Não foi possível salvar a modalidade", {
        status: "error",
        description: message,
      });
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!roomType || deleting) return;
    setDeleting(true);
    try {
      await deleteRoomType(roomType.id);
      invalidateAgendaCache();
      setConfirmDelete(false);
      toast("Modalidade excluída", {
        status: "success",
        description: `${roomType.name} saiu do cadastro.`,
      });
      if (focusedRef.current) router.back();
    } catch (err) {
      const message = traduzErroAdmin(err, "modalidade");
      setConfirmDelete(false);
      setFormError(message);
      toast("Não foi possível excluir a modalidade", {
        status: "error",
        description: message,
      });
    } finally {
      setDeleting(false);
    }
  }

  const nameField = (
<Input
  label="Nome da modalidade"
  value={name}
  onChangeText={setName}
  placeholder="Ex.: Convencional, Lúdico infantil…"
  autoCapitalize="words"
  error={nameError ?? undefined}
  reserveErrorLine
  leftIcon={({ size, color }) => (
    <MaterialSymbol name="category" size={size} color={color} />
  )}
/>
  );
  const descriptionField = (
<Input
  label="Descrição (opcional)"
  value={description}
  onChangeText={setDescription}
  placeholder="Ex.: Atendimento individual convencional"
  autoCapitalize="sentences"
  multiline
/>
  );
  const activeField = (
<View className="mt-5">
  <SwitchRow
    icon="category"
    title="Modalidade ativa"
    description="Modalidade inativa não aceita novas reservas."
    checked={isActive}
    onCheckedChange={setIsActive}
  />
</View>
  );

  if (inModal) {
    return (
      <MorphingModal
        view={step}
        onClose={() => onClose?.()}
        onBack={stepIndex > 0 ? () => goStep(STEP_ORDER[stepIndex - 1]) : undefined}
        bottomInset={insets.bottom}
        dragHandleOnly
        accessibilityLabel="Nova modalidade"
      >
        <View>
          <MorphingModalHeader title="Nova modalidade" />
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
              {step === "nome" ? (
                <FormSection title="Nome da modalidade">{nameField}</FormSection>
              ) : step === "detalhes" ? (
                <FormSection title="Descrição e status">
                  {descriptionField}
                  {activeField}
                </FormSection>
              ) : (
                <>
                  <FormSection title="Resumo">
                    <Text className="text-base font-semibold text-foreground">
                      {name.trim() || "Nova modalidade"}
                    </Text>
                    <Text className="mt-2 text-sm leading-5 text-muted">
                      {description.trim() || "Sem descrição"}
                      {"\n"}
                      {isActive ? "Ativa" : "Inativa"} — depois ligue esta
                      modalidade nas salas que a atendem.
                    </Text>
                  </FormSection>
                  <FormError message={formError} />
                  <SlideButton
                    label="Deslize para cadastrar"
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
                onPress={() => {
                  if (step === "nome") setNameError(nameProblem());
                  goStep(STEP_ORDER[stepIndex + 1]);
                }}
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
            <Button variant="outline" size="lg" className="mt-4 w-full" disabled={saving} onPress={() => goStep("detalhes")}>
              Voltar
            </Button>
          )}
        </View>
      </MorphingModal>
    );
  }

  return (
    <Screen
      title={isEdit ? "Editar modalidade" : "Nova modalidade"}
      onBack={saving || deleting ? undefined : () => router.back()}
    >
      <FormSection title="Dados da modalidade">
        <View className="gap-3">
          {nameField}
          {descriptionField}
        </View>

        {activeField}
        {/* {isEdit && roomType && !isActive && roomType.futureBookings > 0 ? (
          <View className="mt-4">
            <InfoCard icon="warning">
              Esta modalidade tem {roomType.futureBookings}{" "}
              {roomType.futureBookings === 1
                ? "reserva confirmada futura"
                : "reservas confirmadas futuras"}
              . Desativar não cancela nenhuma — elas continuam na agenda.
            </InfoCard>
          </View>
        ) : null}
        {isEdit && roomType ? (
          <Text className="mt-4 text-sm leading-5 text-muted">
            Ligada em {roomType.roomCount}{" "}
            {roomType.roomCount === 1 ? "sala" : "salas"}. Para mudar, edite
            cada sala em Configurações → Salas.
          </Text>
        ) : null} */}
      </FormSection>

      <FormError message={formError} />

      <Button
        size="lg"
        className="w-full"
        disabled={saving || deleting}
        onPress={() => void onSave()}
      >
        {saving
          ? "Salvando…"
          : isEdit
            ? "Salvar alterações"
            : "Cadastrar modalidade"}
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

      {isEdit && roomType ? (
        <FormSection title="Excluir modalidade">
          {canDelete ? (
            <>
              <Text className="text-sm leading-5 text-muted">
                Esta modalidade nunca teve reserva nem série, então pode ser
                excluída de vez. A ligação com as salas some junto.
              </Text>
              <View className="mt-4">
                <Button
                  variant="destructive"
                  size="lg"
                  className="w-full"
                  disabled={saving || deleting}
                  onPress={() => setConfirmDelete(true)}
                >
                  Excluir modalidade
                </Button>
              </View>
            </>
          ) : (
            <Text className="text-sm leading-5 text-muted">
              Esta modalidade já tem{" "}
              {roomType.totalBookings > 0
                ? `${roomType.totalBookings} ${roomType.totalBookings === 1 ? "reserva" : "reservas"}`
                : ""}
              {roomType.totalBookings > 0 && roomType.totalSeries > 0 ? " e " : ""}
              {roomType.totalSeries > 0
                ? `${roomType.totalSeries} ${roomType.totalSeries === 1 ? "série recorrente" : "séries recorrentes"}`
                : ""}{" "}
              no histórico, então não pode ser excluída. Para tirar de uso,
              desative acima.
            </Text>
          )}
        </FormSection>
      ) : null}

      <ConfirmSheet
        open={confirmDelete}
        title={roomType ? `Excluir ${roomType.name}?` : "Excluir modalidade?"}
        description="A modalidade sai do cadastro de vez e a ligação com as salas some junto. Isso não tem volta — se a ideia é só tirar de uso por um tempo, volte e desative a modalidade."
        confirmLabel="Excluir modalidade de vez"
        busyLabel="Excluindo…"
        busy={deleting}
        onConfirm={() => void onDelete()}
        onClose={() => setConfirmDelete(false)}
      />
    </Screen>
  );
}
