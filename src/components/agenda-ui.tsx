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
import { MaterialSymbol } from "./MaterialSymbol";

/** Peças visuais compartilhadas por Início, Agenda e Salas (fase 3). */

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
  onPress,
}: {
  booking: BookingDetailed;
  showRoom?: boolean;
  onPress?: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const content = (
    <View className="flex-row items-center gap-3 rounded-2xl bg-surface px-4 py-3">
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
  onPress,
}: {
  block: BlockDetailed;
  showRoom?: boolean;
  onPress?: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const content = (
    <View className="flex-row items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3">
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
        <View key={i} className="rounded-3xl bg-surface p-5">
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

/** Vazio honesto: ainda não há salas cadastradas (administração, fase 6). */
export function NoRoomsState() {
  return (
    <EmptyState
      icon="door_open"
      title="Nenhuma sala cadastrada ainda"
      description="A administração cadastra as salas e liga cada uma às modalidades que ela atende. Assim que existirem salas, a agenda aparece aqui."
      phase="Cadastro pela administração · fase 6"
    />
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-start justify-between gap-4 py-2">
      <Text className="text-sm text-muted">{label}</Text>
      <Text className="flex-1 text-right text-sm font-medium text-foreground">
        {value}
      </Text>
    </View>
  );
}

/** Detalhe somente leitura de uma reserva (editar/cancelar: fase 4). */
export function BookingDetailSheet({
  booking,
  onClose,
}: {
  booking: BookingDetailed | null;
  onClose: () => void;
}) {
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
            title={booking.professionalName}
            description={`${booking.roomName} · ${booking.roomTypeName}`}
          />
          <BottomSheetScrollView contentContainerClassName="px-5 pb-8">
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
            <Text className="mt-4 text-xs leading-5 text-muted">
              Editar e cancelar reservas chega na fase 4. Por enquanto, esta
              folha é só para consulta.
            </Text>
          </BottomSheetScrollView>
        </>
      ) : null}
    </BottomSheet>
  );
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
          <BottomSheetScrollView contentContainerClassName="px-5 pb-8">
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
            <Text className="mt-4 text-xs leading-5 text-muted">
              Bloqueios são criados pela administração (fase 6).
            </Text>
          </BottomSheetScrollView>
        </>
      ) : null}
    </BottomSheet>
  );
}
