import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Text, useColorScheme, View } from "react-native";

import { Button } from "../../src/components/button";
import {
  ExchangeCard,
  ExchangeConfirmSheet,
  ExchangeEmpty,
  ExchangeSection,
  NotificationRow,
  type PendingExchangeAction,
} from "../../src/components/exchange-ui";
import { Loader } from "../../src/components/loader";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import { useExchangesData } from "../../src/hooks/use-exchanges-data";
import { useAuth } from "../../src/lib/auth";
import {
  markAllNotificationsRead,
  markNotificationRead,
  traduzErroTroca,
} from "../../src/lib/exchanges";
import { palette } from "../../src/lib/theme";
import type { AppNotification } from "../../src/lib/types";

/**
 * Aba Trocas (fase 5): avisos, pedidos recebidos/enviados, pedidos de
 * outras profissionais (só a administração vê, pela RLS) e histórico.
 * Pedir uma troca começa no detalhe da própria reserva, na Agenda —
 * aqui não há botão falso de novo pedido.
 */
export default function Trocas() {
  const router = useRouter();
  const { profile } = useAuth();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const { data, loading, refreshing, error, refresh, retry, reload } =
    useExchangesData();
  const [pendingAction, setPendingAction] =
    useState<PendingExchangeAction | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const myId = profile?.id ?? "";
  const isAdmin = profile?.role === "admin";

  const sections = useMemo(() => {
    const exchanges = data?.exchanges ?? [];
    const pending = exchanges.filter((e) => e.status === "pendente");
    return {
      received: pending.filter((e) => e.target_id === myId),
      sent: pending.filter((e) => e.requester_id === myId),
      others: isAdmin
        ? pending.filter((e) => e.target_id !== myId && e.requester_id !== myId)
        : [],
      history: exchanges
        .filter((e) => e.status !== "pendente")
        .sort((a, b) =>
          (b.decided_at ?? b.created_at).localeCompare(
            a.decided_at ?? a.created_at,
          ),
        ),
    };
  }, [data, isAdmin, myId]);

  const notifications = data?.notifications ?? [];
  const unreadCount = notifications.filter((n) => n.read_at === null).length;

  async function handleNotificationPress(notification: AppNotification) {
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
      title="Trocas"
      subtitle="Pedidos de troca de sala entre profissionais, sempre com aprovação."
      refreshing={refreshing}
      onRefresh={() => void refresh()}
    >
      <View className="flex-row items-start gap-3 rounded-3xl bg-primary-soft p-4">
        <MaterialSymbol name="swap_horiz" size={22} color={colors.primary} />
        <View className="flex-1 gap-2">
          <Text className="text-sm leading-5 text-foreground">
            Para pedir uma troca, abra a sua reserva futura na Agenda e toque
            em <Text className="font-semibold">Pedir troca de sala</Text>. A
            reserva original fica intacta enquanto o pedido estiver pendente
            — as salas só invertem se a outra profissional aceitar.
          </Text>
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            onPress={() => router.push("/(tabs)/agenda")}
          >
            Abrir a Agenda
          </Button>
        </View>
      </View>

      {loading && !data ? (
        <View className="items-center gap-3 rounded-3xl bg-surface px-6 py-10">
          <Loader variant="spinner" size={36} color={colors.primary} label="Carregando trocas e avisos" />
          <Text className="text-sm text-muted">Carregando trocas e avisos…</Text>
        </View>
      ) : error && !data ? (
        <View className="gap-3 rounded-3xl bg-surface p-5">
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
      ) : data ? (
        <>
          <ExchangeSection
            title="Avisos"
            description={
              unreadCount > 0
                ? `${unreadCount} ${unreadCount === 1 ? "aviso não lido" : "avisos não lidos"}.`
                : undefined
            }
          >
            {notifications.length === 0 ? (
              <ExchangeEmpty text="Nenhum aviso por aqui. Pedidos de troca e respostas aparecem nesta lista." />
            ) : (
              <>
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
              </>
            )}
          </ExchangeSection>

          <ExchangeSection
            title="Recebidas"
            description="Pedidos esperando a sua decisão."
          >
            {sections.received.length === 0 ? (
              <ExchangeEmpty text="Nenhum pedido recebido aguardando resposta." />
            ) : (
              sections.received.map((exchange) => (
                <ExchangeCard
                  key={exchange.id}
                  exchange={exchange}
                  myId={myId}
                  isAdmin={isAdmin}
                  compatSet={data.compatSet}
                  onAction={setPendingAction}
                />
              ))
            )}
          </ExchangeSection>

          <ExchangeSection
            title="Enviadas"
            description="Pedidos que você fez e ainda aguardam resposta."
          >
            {sections.sent.length === 0 ? (
              <ExchangeEmpty text="Você não tem pedidos de troca aguardando resposta." />
            ) : (
              sections.sent.map((exchange) => (
                <ExchangeCard
                  key={exchange.id}
                  exchange={exchange}
                  myId={myId}
                  isAdmin={isAdmin}
                  compatSet={data.compatSet}
                  onAction={setPendingAction}
                />
              ))
            )}
          </ExchangeSection>

          {isAdmin ? (
            <ExchangeSection
              title="De outras profissionais"
              description="Pedidos entre outras profissionais, visíveis para você porque é administração. Você pode aceitar, recusar ou cancelar por elas."
            >
              {sections.others.length === 0 ? (
                <ExchangeEmpty text="Nenhum pedido pendente entre outras profissionais." />
              ) : (
                sections.others.map((exchange) => (
                  <ExchangeCard
                    key={exchange.id}
                    exchange={exchange}
                    myId={myId}
                    isAdmin={isAdmin}
                    compatSet={data.compatSet}
                    onAction={setPendingAction}
                  />
                ))
              )}
            </ExchangeSection>
          ) : null}

          <ExchangeSection
            title="Histórico"
            description="Pedidos já aceitos, recusados ou cancelados."
          >
            {sections.history.length === 0 ? (
              <ExchangeEmpty text="Nenhuma troca decidida ainda. Quando um pedido for aceito, recusado ou cancelado, ele fica registrado aqui." />
            ) : (
              sections.history.map((exchange) => (
                <ExchangeCard
                  key={exchange.id}
                  exchange={exchange}
                  myId={myId}
                  isAdmin={isAdmin}
                  compatSet={data.compatSet}
                  onAction={setPendingAction}
                />
              ))
            )}
          </ExchangeSection>
        </>
      ) : null}

      <ExchangeConfirmSheet
        pending={pendingAction}
        onClose={() => setPendingAction(null)}
        onDone={() => void reload()}
      />
    </Screen>
  );
}
