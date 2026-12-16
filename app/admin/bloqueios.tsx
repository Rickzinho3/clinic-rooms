import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { AdminGate, ConfirmSheet } from "../../src/components/admin/admin-ui";
import { NewBlockModal } from "../../src/components/admin/new-block-modal";
import type { Profile } from "../../src/lib/types";
import { ErrorCard, RoomDot, SkeletonCards } from "../../src/components/agenda-ui";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import { invalidateAgendaCache } from "../../src/hooks/use-agenda-data";
import { useAdminData } from "../../src/hooks/use-admin-data";
import {
  deleteBlock,
  traduzErroAdmin,
  type AdminBlock,
} from "../../src/lib/admin";
import {
  dayKeyOf,
  formatDayLong,
  formatTime,
  todayKey,
} from "../../src/lib/dates";
import { useAppTheme } from "../../src/lib/theme-provider";

/**
 * Administração → Bloqueios (fase 6): atuais e futuros por sala, criar e
 * remover. Bloqueio passado não aparece (já cumpriu o papel na agenda).
 */
export default function AdminBloqueios() {
  return (
    <AdminGate>
      {(profile) => <AdminBloqueiosContent currentUser={profile} />}
    </AdminGate>
  );
}

function blockPeriodLabel(block: AdminBlock): string {
  const startDay = dayKeyOf(new Date(block.starts_at));
  const endDay = dayKeyOf(new Date(block.ends_at));
  const today = todayKey();
  const startLabel =
    startDay === today
      ? `hoje, ${formatTime(block.starts_at)}`
      : `${formatDayLong(startDay)}, ${formatTime(block.starts_at)}`;
  const endLabel =
    endDay === startDay
      ? formatTime(block.ends_at)
      : endDay === today
        ? `hoje, ${formatTime(block.ends_at)}`
        : `${formatDayLong(endDay)}, ${formatTime(block.ends_at)}`;
  return `${startLabel} até ${endLabel}`;
}

function AdminBloqueiosContent({ currentUser }: { currentUser: Profile }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();
  const [removing, setRemoving] = useState<AdminBlock | null>(null);
  const [newBlockOpen, setNewBlockOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  async function onRemove() {
    if (!removing || busy) return;
    setBusy(true);
    try {
      await deleteBlock(removing.id);
      invalidateAgendaCache();
      toast("Bloqueio removido", {
        status: "success",
        description: `${removing.roomName} sem este bloqueio no período.`,
      });
      setRemoving(null);
      await refresh();
    } catch (err) {
      const message = traduzErroAdmin(err, "bloqueio");
      setRemoving(null);
      toast("Não foi possível remover o bloqueio", {
        status: "error",
        description: message,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      title="Bloqueios"
      // subtitle="Sala fora da agenda por um período."
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Voltar"
        // onPress={onBack}
        onPress={() => setNewBlockOpen(true)}
        className="absolute right-0 top-[-72] flex-row w-30 gap-1 px-2 h-11 items-center rounded-full border border-border bg-surface active:opacity-70"
      >
        <MaterialSymbol
          name="add"
          size={30}
          style={{ color: colors.foreground }}
        />
        <Text className="text-foreground">Adicionar</Text>
      </Pressable>
      {/* <Button
        size="lg"
        className="w-full"
        onPress={() => setNewBlockOpen(true)}
      >
        Novo bloqueio
      </Button> */}

      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : !data || data.blocks.length === 0 ? (
        <EmptyState
          icon="block"
          title="Nenhum bloqueio atual ou futuro"
          description="Manutenção, feriado, uso externo: crie um bloqueio e a sala sai da agenda na hora."
        />
      ) : (
        data.blocks.map((block) => {
          const ongoing = new Date(block.starts_at).getTime() <= nowMs;
          return (
            <View key={block.id} className="rounded-[28px] border border-border bg-surface p-5">
              <View className="flex-row items-center gap-2.5">
                <RoomDot color={block.roomColor} />
                <Text className="flex-1 text-base font-bold text-foreground">
                  {block.roomName} bloqueada
                </Text>
                {ongoing ? (
                  <View className="rounded-full bg-surface-muted px-2.5 py-1">
                    <Text className="text-xs font-semibold text-foreground">
                      Agora
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text className="mt-1.5 text-sm capitalize leading-5 text-muted">
                {blockPeriodLabel(block)}
              </Text>
              {block.reason ? (
                <Text className="mt-1 text-sm leading-5 text-foreground">
                  {block.reason}
                </Text>
              ) : (
                <Text className="mt-1 text-sm text-muted">Sem motivo informado.</Text>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remover bloqueio de ${block.roomName}`}
                onPress={() => setRemoving(block)}
                className="mt-4 flex-row items-center gap-2 self-start rounded-full bg-surface-muted px-4 py-2.5 active:opacity-70"
              >
                <MaterialSymbol name="delete" size={18} color={colors.destructive} />
                <Text className="text-sm font-semibold text-foreground">
                  Remover bloqueio
                </Text>
              </Pressable>
            </View>
          );
        })
      )}

      <NewBlockModal
        open={newBlockOpen}
        currentUser={currentUser}
        onClose={() => setNewBlockOpen(false)}
        onCreated={() => void refresh()}
      />
      <ConfirmSheet
        open={removing !== null}
        title={removing ? `Remover o bloqueio de ${removing.roomName}?` : "Remover bloqueio?"}
        description={
          removing
            ? `${blockPeriodLabel(removing)}${removing.reason ? ` · ${removing.reason}` : ""}. O bloqueio sai da agenda na hora.`
            : ""
        }
        confirmLabel="Remover bloqueio"
        busyLabel="Removendo…"
        busy={busy}
        onConfirm={() => void onRemove()}
        onClose={() => setRemoving(null)}
      />
    </Screen>
  );
}
