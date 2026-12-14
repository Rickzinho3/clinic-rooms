import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, useColorScheme, View } from "react-native";

import { invalidateAgendaCache } from "../../hooks/use-agenda-data";
import {
  createRoom,
  deleteRoom,
  traduzErroAdmin,
  updateRoom,
  type AdminRoom,
  type AdminRoomType,
} from "../../lib/admin";
import { palette } from "../../lib/theme";
import { Chip, RoomDot } from "../agenda-ui";
import { Button } from "../button";
import { Checkbox } from "../checkbox";
import { Input } from "../input";
import { MaterialSymbol } from "../MaterialSymbol";
import { Screen } from "../Screen";
import { toast } from "../toast";
import { ConfirmSheet, FormError, FormSection, InfoCard, SwitchRow, useFocusedRef } from "./admin-ui";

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

export function RoomForm({
  room,
  roomTypes,
}: {
  /** Presente = edição. */
  room?: AdminRoom;
  roomTypes: AdminRoomType[];
}) {
  const router = useRouter();
  const focusedRef = useFocusedRef();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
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
  const [formError, setFormError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [capacityError, setCapacityError] = useState<string | null>(null);

  const canDelete =
    isEdit && room !== undefined && room.totalBookings === 0 && room.totalSeries === 0;
  const activeTypeCount = roomTypes.filter(
    (t) => t.is_active && typeIds.includes(t.id),
  ).length;

  function toggleType(typeId: string, checked: boolean) {
    setTypeIds((current) =>
      checked ? [...current, typeId] : current.filter((id) => id !== typeId),
    );
  }

  async function onSave() {
    if (saving || deleting) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Dê um nome para a sala, ex.: Sala 1.");
      return;
    }
    if (trimmedName.length > 80) {
      setNameError("Use no máximo 80 caracteres.");
      return;
    }
    setNameError(null);

    let capacityValue: number | null = null;
    if (capacity.trim()) {
      const parsed = Number(capacity.trim());
      if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 999) {
        setCapacityError("Capacidade é um número de pessoas, ex.: 4. Ou deixe vazio.");
        return;
      }
      capacityValue = parsed;
    }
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
      if (isEdit && room) {
        await updateRoom(
          room.id,
          input,
          room.roomTypes.map((t) => t.id),
        );
      } else {
        await createRoom(input);
      }
      invalidateAgendaCache();
      toast(isEdit ? "Sala atualizada" : "Sala cadastrada", {
        status: "success",
        description:
          typeIds.length === 0
            ? `${trimmedName} foi salva sem modalidades — ela ainda não aparece para reserva.`
            : `${trimmedName} · ${typeIds.length} ${typeIds.length === 1 ? "modalidade ligada" : "modalidades ligadas"}.`,
      });
      if (focusedRef.current) router.back();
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

  return (
    <Screen
      title={isEdit ? "Editar sala" : "Nova sala"}
      subtitle={
        isEdit
          ? "Nome, modalidades e status da sala."
          : "Cadastre a sala e ligue as modalidades que ela atende."
      }
      onBack={saving || deleting ? undefined : () => router.back()}
    >
      <FormSection title="Dados da sala">
        <View className="gap-3">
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

        <View className="mb-2 mt-4 flex-row items-center gap-2">
          <MaterialSymbol name="palette" size={18} color={colors.primary} />
          <Text className="text-sm font-medium text-foreground">Cor na agenda</Text>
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
              . Desativar não cancela nenhuma — cancele ou troque as reservas
              na Agenda, se for o caso.
            </InfoCard>
          </View>
        ) : null}
      </FormSection>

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
              Sem nenhuma modalidade ligada, esta sala não aparece para
              reserva. Ligue pelo menos uma para ela entrar na agenda de
              reservas.
            </InfoCard>
          </View>
        ) : activeTypeCount === 0 ? (
          <View className="mt-4">
            <InfoCard icon="warning">
              As modalidades ligadas estão inativas, então a sala ainda não
              aceita reservas. Ative uma modalidade em Administração →
              Modalidades.
            </InfoCard>
          </View>
        ) : null}
      </FormSection>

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
                Esta sala nunca teve reserva nem série, então pode ser
                excluída de vez. Os bloqueios dela, se houver, somem junto.
              </Text>
              <View className="mt-4">
                <Button
                  variant="outline"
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
