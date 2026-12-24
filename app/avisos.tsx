import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { Button } from "../src/components/button";
import {
  ExchangeEmpty,
  NotificationRow,
} from "../src/components/exchange-ui";
import { Loader } from "../src/components/loader";
import { MaterialSymbol } from "../src/components/MaterialSymbol";
import { Screen } from "../src/components/Screen";
import { toast } from "../src/components/toast";
import { useExchangesData } from "../src/hooks/use-exchanges-data";
import { useAuth } from "../src/lib/auth";
import {
  markAllNotificationsRead,
  markNotificationRead,
  traduzErroTroca,
} from "../src/lib/exchanges";
import { useAppTheme } from "../src/lib/theme-provider";
import type { AppNotification } from "../src/lib/types";

/**
 * Avisos (0.16.0): saíram da aba Trocas e moram na Home, atrás do
 * botão do canto superior direito. Mesmo conteúdo e ações de antes —
 * tocar numa não lida marca como lida, "Marcar todas como lidas" —
 * com o mesmo Realtime (useExchangesData assina notifications).
 */
export default function Avisos() {
  const router = useRouter();
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const { data, loading, refreshing, error, refresh, retry, reload } =
    useExchangesData();
  const [markingAll, setMarkingAll] = useState(false);

  const notifications = data?.notifications ?? [];
  const unreadCount = notifications.filter((n) => n.read_at === null).length;

  async function handleNotificationPress(notification: AppNotification) {
    // Renovação de recorrência (1.21.0): tocar abre o formulário
    // pré-preenchido da série (e marca como lido no caminho).
    const seriesId =
      notification.type === "series_renewal"
        ? notification.reference?.series_id
        : null;
    if (typeof seriesId === "string" && seriesId) {
      if (notification.read_at === null) {
        void markNotificationRead(notification.id).catch(() => undefined);
      }
      router.push(`/reserva/nova?renovar=${seriesId}` as never);
      return;
    }
    if (notification.read_at !== null) return;
    try {
      await markNotificationRead(notification.id);
      await reload();
    } catch (err) {
      toast("Não foi possível marcar como lido", {
        status: "error",
        description: traduzErroTroca(err),
      });
    }
  }

  async function handleMarkAllRead() {
    if (!profile || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead(profile.id);
      await reload();
    } catch (err) {
      toast("Não foi possível marcar os avisos como lidos", {
        status: "error",
        description: traduzErroTroca(err),
      });
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <Screen
      title="Avisos"
      subtitle={
        unreadCount > 0
          ? `${unreadCount} ${unreadCount === 1 ? "aviso não lido" : "avisos não lidos"}.`
          : "Tudo lido por aqui."
      }
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
    >
      {loading && !data ? (
        <View className="items-center gap-3 rounded-[28px] border border-border bg-surface px-6 py-10">
          <Loader
            variant="spinner"
            size={36}
            color={colors.primary}
            label="Carregando avisos"
          />
          <Text className="text-sm text-muted">Carregando avisos…</Text>
        </View>
      ) : error && !data ? (
        <View className="gap-3 rounded-[28px] border border-border bg-surface p-5">
          <View className="flex-row items-start gap-2.5">
            <MaterialSymbol name="warning" size={20} color={colors.destructive} />
            <Text className="flex-1 text-sm leading-5 text-foreground">
              {error}
            </Text>
          </View>
          <Button size="lg" className="w-full" onPress={() => void retry()}>
            Tentar de novo
          </Button>
        </View>
      ) : notifications.length === 0 ? (
        <ExchangeEmpty text="Nenhum aviso por aqui." />
      ) : (
        <View className="gap-2.5">
          {notifications.map((notification) => (
            <NotificationRow
              key={notification.id}
              notification={notification}
              onPress={(n) => void handleNotificationPress(n)}
            />
          ))}
          {unreadCount > 0 ? (
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              disabled={markingAll}
              onPress={() => void handleMarkAllRead()}
            >
              {markingAll ? "Marcando…" : "Marcar todas como lidas"}
            </Button>
          ) : null}
        </View>
      )}
    </Screen>
  );
}
