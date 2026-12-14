import { useState, type ReactNode } from "react";
import { Pressable, Text, useColorScheme, View } from "react-native";

import { invalidateAgendaCache } from "../hooks/use-agenda-data";
import type { BookingDetailed } from "../lib/agenda-data";
import {
  dayKeyOf,
  formatDayLong,
  formatTime,
  formatTimeRange,
} from "../lib/dates";
import {
  acceptExchange,
  cancelExchange,
  crossCompatibility,
  exchangeStaleReason,
  rejectExchange,
  traduzErroTroca,
  type ExchangeDetailed,
} from "../lib/exchanges";
import { palette } from "../lib/theme";
import type { AppNotification, ExchangeStatus } from "../lib/types";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
} from "./bottom-sheet";
import { Button } from "./button";
import { MaterialSymbol, type MaterialSymbolName } from "./MaterialSymbol";
import { toast } from "./toast";

/**
 * Peças visuais das trocas (fase 5): seção, cartão de pedido, aviso e a
 * folha de confirmação de aceitar/recusar/cancelar. As permissões aqui
 * espelham as RPCs — destinatária ou administração decide, solicitante
 * ou administração cancela — mas quem manda é o banco.
 */

export type ExchangeAction = "aceitar" | "recusar" | "cancelar";

export interface PendingExchangeAction {
  exchange: ExchangeDetailed;
  action: ExchangeAction;
}

export function formatWhen(iso: string): string {
  const day = formatDayLong(dayKeyOf(new Date(iso)));
  return `${day} · ${formatTime(iso)}`;
}

export function ExchangeSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-3">
      <View>
        <Text className="text-lg font-semibold text-foreground">{title}</Text>
        {description ? (
          <Text className="mt-0.5 text-sm leading-5 text-muted">
            {description}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function ExchangeEmpty({ text }: { text: string }) {
  return (
    <View className="rounded-3xl bg-surface px-5 py-5">
      <Text className="text-sm leading-5 text-muted">{text}</Text>
    </View>
  );
}

/** Resumo de uma reserva dentro do cartão de troca / da tela de pedir. */
export function BookingSummary({
  label,
  booking,
  fallbackName,
}: {
  label: string;
  booking: BookingDetailed | null;
  fallbackName?: string;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  return (
    <View className="flex-1 rounded-2xl bg-surface-muted p-3.5">
      <Text className="text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </Text>
      {booking ? (
        <>
          <Text className="mt-1.5 text-sm font-semibold text-foreground">
            {booking.professionalName}
          </Text>
          <View className="mt-1.5 gap-1">
            <View className="flex-row items-center gap-1.5">
              <MaterialSymbol
                name="meeting_room"
                size={15}
                color={colors.primary}
              />
              <Text className="flex-1 text-xs leading-4 text-foreground">
                {booking.roomName}
              </Text>
            </View>
            <View className="flex-row items-center gap-1.5">
              <MaterialSymbol name="category" size={15} color={colors.muted} />
              <Text className="flex-1 text-xs leading-4 text-muted">
                {booking.roomTypeName}
              </Text>
            </View>
            <View className="flex-row items-center gap-1.5">
              <MaterialSymbol name="schedule" size={15} color={colors.muted} />
              <Text className="flex-1 text-xs leading-4 text-muted">
                {formatDayLong(dayKeyOf(new Date(booking.starts_at)))},{" "}
                {formatTimeRange(booking.starts_at, booking.ends_at)}
              </Text>
            </View>
          </View>
          {booking.status === "cancelada" ? (
            <Text className="mt-2 text-xs font-semibold text-destructive">
              Reserva cancelada
            </Text>
          ) : null}
        </>
      ) : (
        <Text className="mt-1.5 text-sm leading-5 text-muted">
          {fallbackName ? `${fallbackName} · ` : ""}reserva não encontrada
          (pode ter sido removida).
        </Text>
      )}
    </View>
  );
}

const STATUS_META: Record<
  ExchangeStatus,
  { label: string; icon: MaterialSymbolName }
> = {
  pendente: { label: "Pendente", icon: "schedule" },
  aceita: { label: "Aceita", icon: "check_circle" },
  recusada: { label: "Recusada", icon: "cancel" },
  cancelada: { label: "Cancelada", icon: "block" },
};

export function ExchangeCard({
  exchange,
  myId,
  isAdmin,
  compatSet,
  onAction,
}: {
  exchange: ExchangeDetailed;
  myId: string;
  isAdmin: boolean;
  compatSet: Set<string>;
  onAction: (pending: PendingExchangeAction) => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const meta = STATUS_META[exchange.status];
  const statusColor =
    exchange.status === "aceita"
      ? colors.primary
      : exchange.status === "pendente"
        ? colors.accentStrong
        : colors.destructive;

  const staleReason = exchangeStaleReason(exchange);
  const cross =
    exchange.requesterBooking && exchange.targetBooking
      ? crossCompatibility(
          exchange.requesterBooking,
          exchange.targetBooking,
          compatSet,
        )
      : null;
  const incompatible = Boolean(
    exchange.status === "pendente" && cross && !cross.compatible,
  );
  const acceptBlockedReason =
    staleReason ??
    (incompatible
      ? "Uma das salas não atende a modalidade da outra reserva agora, então aceitar não é possível. Recuse ou cancele para limpar a lista."
      : null);

  const isRequester = exchange.requester_id === myId;
  const isTarget = exchange.target_id === myId;
  const canDecide =
    exchange.status === "pendente" && (isTarget || isAdmin);
  const canCancel =
    exchange.status === "pendente" && (isRequester || isAdmin);

  const when =
    exchange.status === "pendente"
      ? `Pedido em ${formatWhen(exchange.created_at)}`
      : `${meta.label} em ${formatWhen(exchange.decided_at ?? exchange.updated_at)}`;

  return (
    <View className="gap-3 rounded-3xl bg-surface p-4">
      <View className="flex-row items-center gap-2">
        <MaterialSymbol name={meta.icon} size={20} color={statusColor} filled />
        <Text className="text-sm font-semibold" style={{ color: statusColor }}>
          {meta.label}
        </Text>
        <Text className="flex-1 text-right text-xs text-muted">{when}</Text>
      </View>

      <Text className="text-sm leading-5 text-foreground">
        {isRequester
          ? `Você pediu para trocar de sala com ${exchange.targetName}.`
          : isTarget
            ? `${exchange.requesterName} pediu para trocar de sala com você.`
            : `${exchange.requesterName} pediu para trocar de sala com ${exchange.targetName}.`}
      </Text>

      <View className="flex-row items-stretch gap-2">
        <BookingSummary
          label={isRequester ? "Sua reserva" : "Reserva de quem pediu"}
          booking={exchange.requesterBooking}
          fallbackName={exchange.requesterName}
        />
        <View className="items-center justify-center">
          <MaterialSymbol name="swap_horiz" size={20} color={colors.primary} />
        </View>
        <BookingSummary
          label={isTarget ? "Sua reserva" : "Reserva pedida"}
          booking={exchange.targetBooking}
          fallbackName={exchange.targetName}
        />
      </View>

      {exchange.message ? (
        <View className="rounded-2xl bg-primary-soft p-3.5">
          <Text className="text-xs font-semibold text-foreground">
            Mensagem de {exchange.requesterName}
          </Text>
          <Text className="mt-1 text-sm leading-5 text-foreground">
            {exchange.message}
          </Text>
        </View>
      ) : null}

      {exchange.status === "pendente" && acceptBlockedReason ? (
        <View
          accessibilityRole="alert"
          className="flex-row items-start gap-2.5 rounded-2xl bg-surface-muted p-3.5"
        >
          <MaterialSymbol name="warning" size={18} color={colors.destructive} />
          <Text className="flex-1 text-xs leading-4 text-foreground">
            {acceptBlockedReason}
            {canDecide || canCancel
              ? " Você ainda pode recusar ou cancelar para limpar a lista."
              : ""}
          </Text>
        </View>
      ) : null}

      {canDecide || canCancel ? (
        <View className="gap-2">
          {canDecide ? (
            <>
              <Button
                size="lg"
                className="w-full"
                disabled={Boolean(acceptBlockedReason)}
                onPress={() => onAction({ exchange, action: "aceitar" })}
              >
                Aceitar troca
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="w-full"
                onPress={() => onAction({ exchange, action: "recusar" })}
              >
                Recusar
              </Button>
            </>
          ) : null}
          {canCancel ? (
            <Button
              variant={canDecide ? "ghost" : "outline"}
              size="lg"
              className="w-full"
              onPress={() => onAction({ exchange, action: "cancelar" })}
            >
              Cancelar pedido
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Linha de aviso; tocar numa não lida marca como lida. */
export function NotificationRow({
  notification,
  onPress,
}: {
  notification: AppNotification;
  onPress: (notification: AppNotification) => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const unread = notification.read_at === null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${notification.title}${unread ? ", não lido" : ""}`}
      accessibilityHint={unread ? "Toque para marcar como lido" : undefined}
      onPress={() => onPress(notification)}
      className={`flex-row items-start gap-3 rounded-3xl p-4 active:opacity-70 ${
        unread ? "bg-primary-soft" : "bg-surface"
      }`}
    >
      <MaterialSymbol
        name="notifications"
        size={22}
        color={unread ? colors.primary : colors.muted}
        filled={unread}
      />
      <View className="flex-1">
        <View className="flex-row items-center gap-2">
          <Text
            className={`flex-1 text-sm text-foreground ${
              unread ? "font-bold" : "font-semibold"
            }`}
          >
            {notification.title}
          </Text>
          {unread ? (
            <View
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: colors.accent }}
            />
          ) : null}
        </View>
        {notification.body ? (
          <Text className="mt-0.5 text-sm leading-5 text-muted">
            {notification.body}
          </Text>
        ) : null}
        <Text className="mt-1 text-xs text-muted">
          {formatWhen(notification.created_at)}
          {unread ? " · toque para marcar como lido" : ""}
        </Text>
      </View>
    </Pressable>
  );
}

const ACTION_COPY: Record<
  ExchangeAction,
  { title: string; confirm: string; busy: string; success: string }
> = {
  aceitar: {
    title: "Aceitar a troca?",
    confirm: "Aceitar e trocar as salas",
    busy: "Trocando as salas…",
    success: "Troca aceita",
  },
  recusar: {
    title: "Recusar o pedido?",
    confirm: "Recusar pedido",
    busy: "Recusando…",
    success: "Pedido recusado",
  },
  cancelar: {
    title: "Cancelar o pedido?",
    confirm: "Cancelar pedido",
    busy: "Cancelando…",
    success: "Pedido cancelado",
  },
};

/**
 * Confirmação de aceitar/recusar/cancelar. Erro do servidor aparece
 * dentro da folha, mantendo o contexto; sucesso avisa, invalida a
 * agenda e pede recarga das trocas.
 */
export function ExchangeConfirmSheet({
  pending,
  onClose,
  onDone,
}: {
  pending: PendingExchangeAction | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cada abertura começa limpa (ajuste durante o render, padrão do React).
  const pendingKey = pending
    ? `${pending.exchange.id}:${pending.action}`
    : null;
  const [shownKey, setShownKey] = useState<string | null>(null);
  if (pendingKey !== shownKey) {
    setShownKey(pendingKey);
    setBusy(false);
    setError(null);
  }

  async function handleConfirm() {
    if (!pending || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (pending.action === "aceitar") {
        await acceptExchange(pending.exchange.id);
      } else if (pending.action === "recusar") {
        await rejectExchange(pending.exchange.id);
      } else {
        await cancelExchange(pending.exchange.id);
      }
      invalidateAgendaCache();
      toast(ACTION_COPY[pending.action].success, {
        status: "success",
        description:
          pending.action === "aceitar"
            ? "As salas foram trocadas. Confira a nova sala na agenda."
            : "Nada mudou nas reservas.",
      });
      onDone();
      onClose();
    } catch (err) {
      setError(traduzErroTroca(err));
    } finally {
      setBusy(false);
    }
  }

  const exchange = pending?.exchange ?? null;
  const copy = pending ? ACTION_COPY[pending.action] : null;

  return (
    <BottomSheet
      open={pending !== null}
      onClose={onClose}
      accessibilityLabel={copy?.title ?? "Confirmar ação da troca"}
      labels={{ close: "Fechar", handle: "Alça da folha" }}
    >
      {pending && exchange && copy ? (
        <>
          <BottomSheetHeader
            title={copy.title}
            description={`${exchange.requesterName} ↔ ${exchange.targetName}`}
          />
          <BottomSheetScrollView contentContainerClassName="px-5 pb-8">
            <View className="flex-row items-stretch gap-2">
              <BookingSummary
                label="Reserva de quem pediu"
                booking={exchange.requesterBooking}
                fallbackName={exchange.requesterName}
              />
              <View className="items-center justify-center">
                <MaterialSymbol
                  name="swap_horiz"
                  size={20}
                  color={colors.primary}
                />
              </View>
              <BookingSummary
                label="Reserva pedida"
                booking={exchange.targetBooking}
                fallbackName={exchange.targetName}
              />
            </View>

            <Text className="mt-4 text-sm leading-5 text-foreground">
              {pending.action === "aceitar"
                ? "Aceitar troca as salas das duas reservas na hora. Os dias, horários e modalidades ficam como estão — só as salas invertem. Se algo tiver mudado (conflito, cancelamento), o servidor barra e nada é alterado."
                : pending.action === "recusar"
                  ? "Recusar mantém tudo como está: nenhuma sala muda e quem pediu recebe um aviso aqui no app."
                  : "Cancelar mantém tudo como está: nenhuma sala muda e quem recebeu o pedido recebe um aviso aqui no app."}
            </Text>

            {error ? (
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
                  {error}
                </Text>
              </View>
            ) : null}

            <View className="mt-5 gap-2">
              <Button
                size="lg"
                className="w-full"
                disabled={busy}
                onPress={() => void handleConfirm()}
              >
                {busy ? copy.busy : copy.confirm}
              </Button>
              <Button
                variant="ghost"
                size="lg"
                className="w-full"
                disabled={busy}
                onPress={onClose}
              >
                Voltar, não fazer nada
              </Button>
            </View>
          </BottomSheetScrollView>
        </>
      ) : null}
    </BottomSheet>
  );
}
