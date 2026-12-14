import { Pressable, Text, useColorScheme, View } from "react-native";

import type { BlockDetailed, BookingDetailed } from "../lib/agenda-data";
import {
  dayKeyOf,
  formatDayLong,
  formatDuration,
  formatTime,
  formatTimeRange,
} from "../lib/dates";
import { palette } from "../lib/theme";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
} from "./bottom-sheet";
import { Button } from "./button";
import { EmptyState } from "./EmptyState";
import { GroupedCard, GroupedRow } from "./grouped";
import { MaterialSymbol } from "./MaterialSymbol";

/** Peças visuais compartilhadas por Início, Agenda e Salas. O detalhe da reserva (editar/cancelar) vive em booking-detail-sheet.tsx. */

export function Chip({ label, soft = true }: { label: string; soft?: boolean }) {
  return (
    <View
      className={`rounded-full px-2.5 py-1 ${soft ? "bg-primary-soft" : "bg-surface-muted"}`}
    >
      <Text className="text-xs font-medium text-foreground">{label}</Text>
    </View>
  );
}

/** Bolinha com a cor da sala vinda do banco; sem cor, usa a primária. */
export function RoomDot({ color }: { color: string | null }) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const valid = color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null;
  return (
    <View
      className="h-3 w-3 rounded-full"
      style={{ backgroundColor: valid ?? palette[scheme].primary }}
    />
  );
}

export function BookingRow({
  booking,
  showRoom = true,
  grouped = false,
  divider = false,
  onPress,
}: {
  booking: BookingDetailed;
  showRoom?: boolean;
  /** Dentro de um GroupedCard: sem card próprio, divisor entre linhas. */
  grouped?: boolean;
  /** Injetado pelo GroupedCard. */
  divider?: boolean;
  onPress?: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const content = (
    <View
      className={`flex-row items-center gap-3 px-4 py-3 ${
        grouped
          ? divider
            ? "border-b border-border"
            : ""
          : "rounded-[20px] border border-border bg-surface"
      }`}
    >
      <View className="w-[104px]">
        <Text
          className="text-sm font-semibold text-foreground"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {formatTimeRange(booking.starts_at, booking.ends_at)}
        </Text>
        <Text className="mt-0.5 text-xs text-muted">
          {formatDuration(booking.starts_at, booking.ends_at)}
        </Text>
      </View>
      <RoomDot color={booking.roomColor} />
      <View className="flex-1">
        <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
          {booking.professionalName}
        </Text>
        <Text className="mt-0.5 text-xs text-muted" numberOfLines={1}>
          {showRoom ? `${booking.roomName} · ` : ""}
          {booking.roomTypeName}
        </Text>
      </View>
      {onPress ? (
        <MaterialSymbol name="chevron_right" size={20} color={colors.muted} />
      ) : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Reserva de ${booking.professionalName}, ${booking.roomName}, ${formatTimeRange(booking.starts_at, booking.ends_at)}`}
      onPress={onPress}
      className="active:opacity-70"
    >
      {content}
    </Pressable>
  );
}

export function BlockRow({
  block,
  showRoom = true,
  grouped = false,
  divider = false,
  onPress,
}: {
  block: BlockDetailed;
  showRoom?: boolean;
  /** Dentro de um GroupedCard: sem card próprio, divisor entre linhas. */
  grouped?: boolean;
  /** Injetado pelo GroupedCard. */
  divider?: boolean;
  onPress?: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const content = (
    <View
      className={`flex-row items-center gap-3 px-4 py-3 ${
        grouped
          ? divider
            ? "border-b border-border"
            : ""
          : "rounded-[20px] bg-surface-muted"
      }`}
    >
      <View className="w-[104px]">
        <Text
          className="text-sm font-semibold text-foreground"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {formatTimeRange(block.starts_at, block.ends_at)}
        </Text>
        <Text className="mt-0.5 text-xs text-muted">Bloqueio</Text>
      </View>
      <MaterialSymbol name="block" size={20} color={colors.accentStrong} />
      <View className="flex-1">
        <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
          {showRoom ? `${block.roomName} bloqueada` : "Sala bloqueada"}
        </Text>
        {block.reason ? (
          <Text className="mt-0.5 text-xs text-muted" numberOfLines={2}>
            {block.reason}
          </Text>
        ) : null}
      </View>
      {onPress ? (
        <MaterialSymbol name="chevron_right" size={20} color={colors.muted} />
      ) : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Bloqueio de ${block.roomName}, ${formatTimeRange(block.starts_at, block.ends_at)}`}
      onPress={onPress}
      className="active:opacity-70"
    >
      {content}
    </Pressable>
  );
}

/** Skeleton no formato dos cards enquanto a primeira carga acontece. */
export function SkeletonCards({ count = 3 }: { count?: number }) {
  return (
    <View className="gap-4" accessibilityLabel="Carregando">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className="rounded-[28px] border border-border bg-surface p-5">
          <View className="h-4 w-2/5 rounded-full bg-surface-muted" />
          <View className="mt-3 h-3 w-3/5 rounded-full bg-surface-muted" />
          <View className="mt-2 h-3 w-1/3 rounded-full bg-surface-muted" />
        </View>
      ))}
    </View>
  );
}

export function ErrorCard({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <View className="gap-3">
      <EmptyState
        icon="warning"
        title="Não foi possível carregar"
        description={message}
      />
      <Button variant="outline" size="lg" onPress={onRetry}>
        Tentar de novo
      </Button>
    </View>
  );
}

/** Vazio honesto: ainda não há salas ativas cadastradas. */
export function NoRoomsState() {
  return (
    <EmptyState
      icon="door_open"
      title="Nenhuma sala ativa"
      description="A administração cadastra as salas e liga as modalidades de cada uma. Com sala ativa, a agenda aparece aqui."
      phase="Cadastro pela administração"
    />
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return <GroupedRow label={label} value={value} />;
}

/** Detalhe somente leitura de um bloqueio de sala. */
export function BlockDetailSheet({
  block,
  onClose,
}: {
  block: BlockDetailed | null;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      open={block !== null}
      onClose={onClose}
      accessibilityLabel="Detalhes do bloqueio"
      labels={{ close: "Fechar", handle: "Alça da folha" }}
    >
      {block ? (
        <>
          <BottomSheetHeader
            title={`${block.roomName} bloqueada`}
            description={block.reason ?? "Sem motivo informado"}
          />
          <BottomSheetScrollView contentContainerClassName="px-5 pb-10">
            <GroupedCard>
            <DetailRow
              label="Início"
              value={`${formatDayLong(dayKeyOf(new Date(block.starts_at)))}, ${formatTime(block.starts_at)}`}
            />
            <DetailRow
              label="Fim"
              value={`${formatDayLong(dayKeyOf(new Date(block.ends_at)))}, ${formatTime(block.ends_at)}`}
            />
            {block.reason ? (
              <DetailRow label="Motivo" value={block.reason} />
            ) : null}
            </GroupedCard>
            <Text className="mt-4 text-xs leading-5 text-muted">
              Bloqueios são criados e removidos pela administração, em Configurações → Bloqueios.
            </Text>
          </BottomSheetScrollView>
        </>
      ) : null}
    </BottomSheet>
  );
}
