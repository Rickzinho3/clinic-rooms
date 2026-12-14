import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { invalidateAgendaCache } from "../../hooks/use-agenda-data";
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
import { Screen } from "../Screen";
import { toast } from "../toast";
import { ConfirmSheet, FormError, FormSection, InfoCard, SwitchRow, useFocusedRef } from "./admin-ui";

/**
 * Formulário de modalidade (fase 6): nome, descrição e ativa/inativa.
 * Excluir só sem reservas/séries; com histórico, desativar preserva o
 * registro e tira a modalidade das novas reservas.
 */
export function RoomTypeForm({
  roomType,
  nextSortOrder,
}: {
  /** Presente = edição. */
  roomType?: AdminRoomType;
  /** sort_order da próxima modalidade (só na criação). */
  nextSortOrder: number;
}) {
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
      if (focusedRef.current) router.back();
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

  return (
    <Screen
      title={isEdit ? "Editar modalidade" : "Nova modalidade"}
      subtitle={
        isEdit
          ? "Nome, descrição e status da modalidade."
          : "Depois de cadastrar, ligue a modalidade nas salas que a atendem."
      }
      onBack={saving || deleting ? undefined : () => router.back()}
    >
      <FormSection title="Dados da modalidade">
        <View className="gap-3">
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
          <Input
            label="Descrição (opcional)"
            value={description}
            onChangeText={setDescription}
            placeholder="Ex.: Atendimento individual convencional"
            autoCapitalize="sentences"
            multiline
          />
        </View>

        <View className="mt-5">
          <SwitchRow
            icon="category"
            title="Modalidade ativa"
            description="Modalidade inativa não aceita novas reservas e some das escolhas. As reservas já feitas continuam registradas."
            checked={isActive}
            onCheckedChange={setIsActive}
          />
        </View>
        {isEdit && roomType && !isActive && roomType.futureBookings > 0 ? (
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
            {roomType.roomCount === 1 ? "sala" : "salas"}. Para mudar quais
            salas atendem esta modalidade, edite cada sala em Administração →
            Salas.
          </Text>
        ) : null}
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
                  variant="outline"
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
