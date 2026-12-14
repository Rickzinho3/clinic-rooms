import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, useColorScheme, View } from "react-native";

import { invalidateAgendaCache } from "../hooks/use-agenda-data";
import type { BookingDetailed } from "../lib/agenda-data";
import { useAuth } from "../lib/auth";
import {
  cancelBooking,
  cancelBookingSeries,
  traduzErroReserva,
} from "../lib/booking-mutations";
import {
  dayKeyOf,
  formatDayLong,
  formatDuration,
  formatTime,
} from "../lib/dates";
import { palette } from "../lib/theme";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
} from "./bottom-sheet";
import { Button } from "./button";
import { MaterialSymbol, type MaterialSymbolName } from "./MaterialSymbol";
import { toast } from "./toast";

/**
 * Detalhe da reserva (fases 4–5): consulta para todas; editar/cancelar só
 * para a dona ou a administração, e só em reserva futura. Pedir troca de
 * sala é só da dona (a RLS barra até a administração pedir por outra
 * pessoa; ela edita a reserva diretamente). Reserva de outra
 * profissional continua somente leitura para quem não é administração.
 *
 * Cancelar ocorrência de série tem três alcances, ligados à semântica real
 * da RPC cancel_booking_series (cancela de `p_from` em diante e marca a
 * série como cancelada; anteriores/passadas ficam):
 * - "somente esta": update direto na ocorrência, a série continua;
 * - "esta e as futuras": RPC com p_from = dia desta ocorrência;
 * - "série inteira": RPC sem p_from (de hoje em diante, inclusive
 *   ocorrências futuras anteriores a esta data).
 * Cancelar nunca apaga: status vira "cancelada" e o horário é liberado.
 */

type CancelScope = "esta" | "esta-e-futuras" | "serie-inteira";

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-start justify-between gap-4 py-2">
      <Text className="text-sm text-muted">{label}</Text>
      <Text className="flex-1 text-right text-sm font-medium capitalize text-foreground">
        {value}
      </Text>
    </View>
  );
}

export function BookingDetailSheet({
  booking,
  onClose,
  onChanged,
}: {
  booking: BookingDetailed | null;
  onClose: () => void;
  /** Chamado após cancelar, para a tela recarregar na hora. */
  onChanged?: () => void;
}) {
  const router = useRouter();
  const { profile } = useAuth();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];

  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [scope, setScope] = useState<CancelScope>("esta");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Cada reserva aberta começa no detalhe, sem confirmação pendurada.
  // (Ajuste de estado durante o render, padrão do React para prop nova.)
  const [shownBookingId, setShownBookingId] = useState<string | null>(null);
  if ((booking?.id ?? null) !== shownBookingId) {
    setShownBookingId(booking?.id ?? null);
    setConfirmingCancel(false);
    setScope("esta");
    setCancelError(null);
    setCancelling(false);
  }
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const isOwner = Boolean(profile && booking && booking.professional_id === profile.id);
  const isAdmin = profile?.role === "admin";
  const isFuture = booking
    ? new Date(booking.starts_at).getTime() > nowMs
    : false;
  const canManage = Boolean(booking && (isOwner || isAdmin) && isFuture);
  const isSeries = Boolean(booking?.series_id);

  async function handleCancel() {
    if (!booking || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      let message: string;
      if (isSeries && booking.series_id && scope !== "esta") {
        const from =
          scope === "esta-e-futuras"
            ? dayKeyOf(new Date(booking.starts_at))
            : undefined;
        const count = await cancelBookingSeries(booking.series_id, from);
        message =
          count === 0
            ? "Série encerrada. Nenhuma ocorrência futura estava confirmada."
            : `${count} ${count === 1 ? "ocorrência cancelada" : "ocorrências canceladas"}. Os horários estão livres.`;
      } else {
        await cancelBooking(booking.id);
        message = isSeries
          ? "Esta ocorrência foi cancelada. A série continua nas outras datas."
          : "Reserva cancelada. O horário está livre.";
      }
      invalidateAgendaCache();
      toast("Cancelamento feito", { status: "success", description: message });
      onChanged?.();
      onClose();
    } catch (err) {
      const translated = traduzErroReserva(err);
      setCancelError(translated);
      toast("Não foi possível cancelar", {
        status: "error",
        description: translated,
      });
    } finally {
      setCancelling(false);
    }
  }

  const scopeOptions: {
    value: CancelScope;
    icon: MaterialSymbolName;
    title: string;
    description: string;
  }[] = [
    {
      value: "esta",
      icon: "event_busy",
      title: "Somente esta ocorrência",
      description: "Cancela só esta data. A série continua nas outras semanas.",
    },
    {
      value: "esta-e-futuras",
      icon: "event_repeat",
      title: "Esta e as futuras",
      description:
        "Cancela desta data em diante. As ocorrências anteriores continuam na agenda.",
    },
    {
      value: "serie-inteira",
      icon: "delete",
      title: "Encerrar a série inteira",
      description:
        "Cancela todas as ocorrências futuras da série, inclusive as anteriores a esta data. As passadas ficam no histórico.",
    },
  ];

  return (
    <BottomSheet
      open={booking !== null}
      onClose={onClose}
      accessibilityLabel="Detalhes da reserva"
      labels={{ close: "Fechar", handle: "Alça da folha" }}
    >
      {booking ? (
        <>
          <BottomSheetHeader
            title={
              confirmingCancel ? "Cancelar reserva?" : booking.professionalName
            }
            description={`${booking.roomName} · ${booking.roomTypeName}`}
          />
          <BottomSheetScrollView contentContainerClassName="px-5 pb-8">
            {!confirmingCancel ? (
              <>
                <DetailRow
                  label="Data"
                  value={formatDayLong(dayKeyOf(new Date(booking.starts_at)))}
                />
                <DetailRow
                  label="Horário"
                  value={`${formatTime(booking.starts_at)}–${formatTime(booking.ends_at)}`}
                />
                <DetailRow
                  label="Duração"
                  value={formatDuration(booking.starts_at, booking.ends_at)}
                />
                <DetailRow label="Sala" value={booking.roomName} />
                <DetailRow label="Modalidade" value={booking.roomTypeName} />
                <DetailRow
                  label="Profissional"
                  value={`${booking.professionalName}${isOwner ? " (você)" : ""}`}
                />
                {isSeries ? (
                  <View className="mt-3 flex-row items-start gap-2.5 rounded-2xl bg-primary-soft p-3.5">
                    <MaterialSymbol
                      name="event_repeat"
                      size={18}
                      color={colors.primary}
                    />
                    <Text className="flex-1 text-xs leading-4 text-foreground">
                      Faz parte de uma série recorrente. Editar muda só esta
                      ocorrência; ao cancelar, você escolhe o alcance.
                    </Text>
                  </View>
                ) : null}

                {canManage ? (
                  <View className="mt-5 gap-2">
                    <Button
                      size="lg"
                      className="w-full"
                      onPress={() => {
                        const id = booking.id;
                        onClose();
                        router.push(`/reserva/${id}`);
                      }}
                    >
                      Editar reserva
                    </Button>
                    {isOwner && booking.status === "confirmada" ? (
                      <Button
                        variant="secondary"
                        className="w-full"
                        size="lg"
                        onPress={() => {
                          const id = booking.id;
                          onClose();
                          router.push(`/troca/${id}`);
                        }}
                      >
                        Pedir troca de sala
                      </Button>
                    ) : !isOwner ? (
                      <Text className="text-xs leading-5 text-muted">
                        Pedido de troca só a dona da reserva faz. Como
                        administração, você pode editar esta reserva
                        diretamente para mudar a sala.
                      </Text>
                    ) : null}
                    <Button
                      variant="outline"
                      className="w-full"
                      size="lg"
                      onPress={() => setConfirmingCancel(true)}
                    >
                      Cancelar reserva
                    </Button>
                  </View>
                ) : (
                  <Text className="mt-4 text-xs leading-5 text-muted">
                    {!isFuture
                      ? "Reserva já começada ou passada: fica só para consulta, para o histórico não mudar."
                      : "Reserva de outra profissional: somente leitura. Só a dona (ou a administração) pode editar ou cancelar."}
                  </Text>
                )}
              </>
            ) : (
              <>
                <Text className="text-sm leading-5 text-foreground">
                  {formatDayLong(dayKeyOf(new Date(booking.starts_at)))},{" "}
                  {formatTime(booking.starts_at)}–{formatTime(booking.ends_at)} ·{" "}
                  {booking.roomName}
                  {isAdmin && !isOwner
                    ? ` · reserva de ${booking.professionalName}`
                    : ""}
                  . O horário é liberado na hora; nada é apagado do histórico.
                </Text>

                {isSeries ? (
                  <View className="mt-4 gap-2">
                    <Text className="text-sm font-semibold text-foreground">
                      O que você quer cancelar?
                    </Text>
                    {scopeOptions.map((option) => {
                      const selected = scope === option.value;
                      return (
                        <Pressable
                          key={option.value}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          onPress={() => setScope(option.value)}
                          className={`flex-row items-start gap-3 rounded-2xl px-4 py-3 ${
                            selected
                              ? "border-2 border-destructive bg-surface-muted"
                              : "border-2 border-transparent bg-surface-muted"
                          } active:opacity-70`}
                        >
                          <MaterialSymbol
                            name={option.icon}
                            size={20}
                            color={selected ? colors.destructive : colors.muted}
                          />
                          <View className="flex-1">
                            <Text className="text-sm font-semibold text-foreground">
                              {option.title}
                            </Text>
                            <Text className="mt-0.5 text-xs leading-4 text-muted">
                              {option.description}
                            </Text>
                          </View>
                          {selected ? (
                            <MaterialSymbol
                              name="check_circle"
                              size={20}
                              color={colors.destructive}
                              filled
                            />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}

                {cancelError ? (
                  <View
                    accessibilityRole="alert"
                    className="mt-4 flex-row items-start gap-2.5 rounded-2xl bg-surface-muted p-4"
                  >
                    <MaterialSymbol
                      name="warning"
                      size={20}
                      color={colors.destructive}
                    />
                    <Text className="flex-1 text-sm leading-5 text-foreground">
                      {cancelError}
                    </Text>
                  </View>
                ) : null}

                <View className="mt-5 gap-2">
                  <Button
                    size="lg"
                    disabled={cancelling}
                    onPress={() => void handleCancel()}
                  >
                    {cancelling
                      ? "Cancelando…"
                      : isSeries && scope === "serie-inteira"
                        ? "Encerrar a série"
                        : isSeries && scope === "esta-e-futuras"
                          ? "Cancelar esta e as futuras"
                          : "Confirmar cancelamento"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="lg"
                    disabled={cancelling}
                    onPress={() => setConfirmingCancel(false)}
                  >
                    Voltar, manter a reserva
                  </Button>
                </View>
              </>
            )}
          </BottomSheetScrollView>
        </>
      ) : null}
    </BottomSheet>
  );
}
