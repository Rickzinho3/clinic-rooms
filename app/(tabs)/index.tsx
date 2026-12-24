import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";

import { ErrorCard, NoRoomsState } from "../../src/components/agenda-ui";
import { BookingDetailSheet } from "../../src/components/booking-detail-sheet";
import { Button } from "../../src/components/button";
import { GradientName } from "../../src/components/GradientName";
import { SectionLabel } from "../../src/components/grouped";
import { NewBookingModal } from "../../src/components/new-booking-modal";
import { MaterialSymbol, type MaterialSymbolName } from "../../src/components/MaterialSymbol";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
} from "../../src/components/menu";
import { ProfileAvatar } from "../../src/components/ProfileAvatar";
import { Screen } from "../../src/components/Screen";
import { useReducedMotionPreference } from "../../src/hooks/use-reduced-motion";
import { RiseIn } from "../../src/primitives/rise-in";
import { toast } from "../../src/components/toast";
import { useAgendaData } from "../../src/hooks/use-agenda-data";
import { useUnreadNotifications } from "../../src/hooks/use-unread-notifications";
import type { BookingDetailed } from "../../src/lib/agenda-data";
import {
  bookingsOnDay,
  roomStatusNow,
  type RoomNowStatus,
} from "../../src/lib/availability";
import { useAuth } from "../../src/lib/auth";
import {
  addDays,
  dayRangeUtc,
  formatDayLong,
  formatDuration,
  formatTime,
  formatTimeRange,
  todayKey,
} from "../../src/lib/dates";
import { useAppTheme } from "../../src/lib/theme-provider";
import { roleLabel } from "../../src/lib/types";

/**
 * Início (1.20.0): card da próxima reserva do usuário, kanban de
 * salas agora (Livres · Ocupadas · Bloqueadas, só visualização) e
 * lista rica de hoje/amanhã. Tudo dos dados que useAgendaData já
 * traz (hoje + amanhã) — nenhuma consulta nova. Os Avisos moram
 * aqui desde a 0.16.0, no botão do canto superior direito.
 */
export default function Dashboard() {
  const { profile, session, signOut } = useAuth();
  const router = useRouter();
  const { colors } = useAppTheme();
  const reduceMotion = useReducedMotionPreference();
  const [selectedBooking, setSelectedBooking] =
    useState<BookingDetailed | null>(null);
  // Menu do perfil no canto superior esquerdo (1.1.0), oposto aos avisos.
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [newBookingOpen, setNewBookingOpen] = useState(false);
  const profileMenuAnchor = useRef<ViewInstance>(null);

  async function onSignOut() {
    await signOut();
    toast("Você saiu da conta", { status: "info" });
  }

  const today = todayKey();
  const tomorrow = addDays(today, 1);
  // Sem useMemo: o hook compara o intervalo pelas strings ISO.
  const range = dayRangeUtc(today, addDays(today, 2));
  const { data, loading, refreshing, error, refresh, retry } = useAgendaData(
    range.start,
    range.end,
  );

  const unreadCount = useUnreadNotifications();
  const nome = profile?.display_name ?? session?.user.email ?? "";

  const now = new Date();
  const nowMs = now.getTime();
  const roomStatuses = data
    ? data.rooms.map((room) => ({
        room,
        status: roomStatusNow(room.id, data.bookings, data.blocks, now),
      }))
    : [];
  const livres = roomStatuses.filter((r) => r.status.kind === "livre").length;

  const upcomingToday = data
    ? bookingsOnDay(data.bookings, today).filter(
        (b) => new Date(b.ends_at).getTime() > nowMs,
      )
    : [];
  const upcomingTomorrow = data ? bookingsOnDay(data.bookings, tomorrow) : [];

  // Próxima reserva DO USUÁRIO: a mais cedo que ainda não terminou
  // (inclui a que está acontecendo agora).
  const myId = profile?.id ?? session?.user.id;
  const myNextBooking = data
    ? data.bookings
        .filter(
          (b) =>
            b.professional_id === myId &&
            new Date(b.ends_at).getTime() > nowMs,
        )
        .sort(
          (a, b) =>
            new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
        )[0]
    : undefined;

  return (
    <Screen
      dockClearance
      title={nome ? `Olá, ${nome.split(" ")[0]}` : "Olá"}
      subtitle={formatDayLong(today).replace(/^./, (c) => c.toUpperCase())}
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      topLeftAction={
        <Menu
          open={profileMenuOpen}
          onOpenChange={setProfileMenuOpen}
          anchorRef={profileMenuAnchor}
        >
          <View ref={profileMenuAnchor} collapsable={false}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Perfil e sair"
              onPress={() => setProfileMenuOpen(true)}
              className="h-11 w-11 items-center justify-center rounded-full border border-border bg-surface active:opacity-70"
            >
              <ProfileAvatar
                name={nome}
                avatarPath={profile?.avatar_path}
                size={36}
              />
            </Pressable>
          </View>
          <MenuContent align="start" width={248}>
            <MenuItem
              accessibilityLabel={nome || "Perfil"}
              icon={
                <ProfileAvatar
                  name={nome}
                  avatarPath={profile?.avatar_path}
                  size={22}
                />
              }
              description={
                profile
                  ? roleLabel(profile.role)
                  : (session?.user.email ?? undefined)
              }
              onSelect={() => router.push("/configuracoes/perfil")}
            >
              {profile?.role === "desenvolvedor" ? (
                <GradientName
                  name={nome}
                  className="text-[15px] font-semibold"
                />
              ) : (
                nome || "Perfil"
              )}
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              icon={
                <MaterialSymbol
                  name="person"
                  size={18}
                  color={colors.muted}
                />
              }
              onSelect={() => router.push("/configuracoes/perfil")}
            >
              Ver Perfil
            </MenuItem>
            <MenuItem
              destructive
              icon={
                <MaterialSymbol
                  name="logout"
                  size={18}
                  color={colors.destructive}
                />
              }
              onSelect={() => void onSignOut()}
            >
              Sair
            </MenuItem>
          </MenuContent>
        </Menu>
      }
      topRightAction={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            unreadCount > 0
              ? `Avisos, ${unreadCount} ${unreadCount === 1 ? "não lido" : "não lidos"}`
              : "Avisos"
          }
          onPress={() => router.push("/avisos")}
          className="h-11 w-11 items-center justify-center rounded-full border border-border bg-surface active:opacity-70"
        >
          <MaterialSymbol
            name="notifications"
            size={22}
            color={colors.primary}
            filled={unreadCount > 0}
          />
          {unreadCount > 0 ? (
            <View
              className="absolute -right-1 -top-1 min-w-[18px] items-center justify-center rounded-full px-1"
              style={{ height: 18, backgroundColor: colors.primary }}
            >
              <Text
                className="text-[11px] font-bold"
                style={{ color: colors.onPrimary }}
              >
                {unreadCount > 99 ? "99+" : unreadCount}
              </Text>
            </View>
          ) : null}
        </Pressable>
      }
    >
      {loading && !data ? (
        <HomeSkeleton />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : !data || data.rooms.length === 0 ? (
        <NoRoomsState />
      ) : (
        <>
          {/* Cascata de entrada (1.22.0): só na montagem dos blocos,
              50ms entre eles; aba fica montada, então trocar de aba
              não repete. Reduced motion entra direto. */}
          <RiseIn reduce={reduceMotion}>
          {myNextBooking ? (
            <NextBookingCard
              booking={myNextBooking}
              nowMs={nowMs}
              isTomorrow={!upcomingToday.some((b) => b.id === myNextBooking.id)}
              onPress={() => setSelectedBooking(myNextBooking)}
            />
          ) : (
            <FreeRoomsCard
              livres={livres}
              onNewBooking={() => setNewBookingOpen(true)}
            />
          )}
          </RiseIn>

          <RiseIn reduce={reduceMotion} delay={50}>
          <View>
            <SectionLabel>Salas agora</SectionLabel>
            <RoomsKanban
              roomStatuses={roomStatuses}
              onRoomPress={() => router.push("/salas")}
            />
          </View>
          </RiseIn>

          <RiseIn reduce={reduceMotion} delay={100}>
          <UpcomingSection
            title="Ainda hoje"
            bookings={upcomingToday.slice(0, 5)}
            emptyText="Nada mais hoje."
            nowMs={nowMs}
            showRelative
            onBookingPress={setSelectedBooking}
          />
          </RiseIn>
          <RiseIn reduce={reduceMotion} delay={150}>
          <UpcomingSection
            title="Amanhã"
            bookings={upcomingTomorrow.slice(0, 5)}
            emptyText="Nada amanhã, por enquanto."
            nowMs={nowMs}
            onBookingPress={setSelectedBooking}
          />
          </RiseIn>
        </>
      )}

      <BookingDetailSheet
        booking={selectedBooking}
        onClose={() => setSelectedBooking(null)}
        onChanged={() => void refresh()}
      />
      <NewBookingModal
        open={newBookingOpen}
        onClose={() => setNewBookingOpen(false)}
        onCreated={() => void refresh()}
      />
    </Screen>
  );
}

/** "em 35 min" / "em 2 h 10 min" a partir de agora. */
function relativeFromNow(targetMs: number, nowMs: number): string {
  const minutes = Math.max(1, Math.ceil((targetMs - nowMs) / 60000));
  if (minutes < 60) return `em ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `em ${hours} h` : `em ${hours} h ${rest} min`;
}

function NextBookingCard({
  booking,
  nowMs,
  isTomorrow,
  onPress,
}: {
  booking: BookingDetailed;
  nowMs: number;
  isTomorrow: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const startsMs = new Date(booking.starts_at).getTime();
  const endsMs = new Date(booking.ends_at).getTime();
  const happening = startsMs <= nowMs && endsMs > nowMs;
  const relative = happening
    ? `Agora · termina ${relativeFromNow(endsMs, nowMs)}`
    : isTomorrow
      ? `Amanhã às ${formatTime(booking.starts_at)}`
      : `Começa ${relativeFromNow(startsMs, nowMs)}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Sua próxima reserva: ${booking.roomName}, ${booking.roomTypeName}, ${formatTimeRange(booking.starts_at, booking.ends_at)}. ${relative}`}
      onPress={onPress}
      className="rounded-[28px] p-5 active:opacity-80"
      style={{ backgroundColor: colors.primarySoft }}
    >
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-row items-center gap-2">
          <MaterialSymbol name="event_available" size={18} color={colors.primary} />
          <Text
            className="text-sm font-semibold"
            style={{ color: colors.primary }}
          >
            Sua próxima reserva
          </Text>
        </View>
        <View
          className="rounded-full px-2.5 py-1"
          style={{ backgroundColor: colors.primary }}
        >
          <Text
            className="text-xs font-bold"
            style={{ color: colors.onPrimary }}
          >
            {happening ? "Agora" : relative}
          </Text>
        </View>
      </View>

      <Text
        className="mt-3 text-[32px] font-bold leading-9 text-foreground"
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {formatTimeRange(booking.starts_at, booking.ends_at)}
      </Text>

      <View className="mt-2 flex-row items-center gap-2">
        <View
          className="h-3 w-3 rounded-full"
          style={{ backgroundColor: booking.roomColor ?? colors.primary }}
        />
        <Text
          className="flex-1 text-base font-semibold text-foreground"
          numberOfLines={1}
        >
          {booking.roomName}
        </Text>
        <MaterialSymbol name="chevron_right" size={20} color={colors.muted} />
      </View>
      <Text className="mt-1 text-sm text-muted" numberOfLines={1}>
        {booking.roomTypeName} · {formatDuration(booking.starts_at, booking.ends_at)}
        {happening ? ` · termina ${relativeFromNow(endsMs, nowMs)}` : ""}
      </Text>
    </Pressable>
  );
}

function FreeRoomsCard({
  livres,
  onNewBooking,
}: {
  livres: number;
  onNewBooking: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      className="rounded-[28px] p-5"
      style={{ backgroundColor: colors.primarySoft }}
    >
      <View className="flex-row items-center gap-2">
        <MaterialSymbol name="door_open" size={18} color={colors.primary} />
        <Text className="text-sm font-semibold" style={{ color: colors.primary }}>
          Salas agora
        </Text>
      </View>
      <Text className="mt-3 text-2xl font-bold text-foreground">
        {livres === 0
          ? "Nenhuma sala livre agora"
          : livres === 1
            ? "1 sala livre agora"
            : `${livres} salas livres agora`}
      </Text>
      <Text className="mt-1 text-sm text-muted">
        Você não tem reserva próxima. Quer reservar um horário?
      </Text>
      <Button size="lg" className="mt-4 w-full" onPress={onNewBooking}>
        Nova reserva
      </Button>
    </View>
  );
}

type RoomStatusEntry = {
  room: { id: string; name: string; color: string | null };
  status: RoomNowStatus;
};

const KANBAN_COLUMNS: {
  kind: RoomNowStatus["kind"];
  title: string;
  icon: MaterialSymbolName;
  emptyText: string;
}[] = [
  { kind: "livre", title: "Livres", icon: "door_open", emptyText: "Nenhuma sala livre agora." },
  { kind: "ocupada", title: "Ocupadas", icon: "event_busy", emptyText: "Nenhuma sala ocupada agora." },
  { kind: "bloqueada", title: "Bloqueadas", icon: "block", emptyText: "Nenhum bloqueio agora." },
];

function RoomsKanban({
  roomStatuses,
  onRoomPress,
}: {
  roomStatuses: RoomStatusEntry[];
  onRoomPress: () => void;
}) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  // Área útil = tela − padding da Screen (px-5). Coluna com ~80%
  // deixa a próxima espiando na borda, sinal de que rola.
  const columnWidth = Math.round((width - 40) * 0.8);
  const gap = 12;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={columnWidth + gap}
      decelerationRate="fast"
      contentContainerStyle={{ gap, paddingRight: 4 }}
    >
      {KANBAN_COLUMNS.map((column) => {
        const entries = roomStatuses.filter((r) => r.status.kind === column.kind);
        const columnColor =
          column.kind === "livre"
            ? colors.primary
            : column.kind === "ocupada"
              ? colors.accentStrong
              : colors.muted;
        return (
          <View
            key={column.kind}
            className="rounded-[28px] bg-surface-muted p-3"
            style={{ width: columnWidth }}
          >
            <View className="flex-row items-center gap-2 px-1 pb-3 pt-1">
              <MaterialSymbol name={column.icon} size={20} color={columnColor} />
              <Text className="flex-1 text-base font-semibold text-foreground">
                {column.title}
              </Text>
              <View
                className="min-w-[24px] items-center rounded-full px-2 py-0.5"
                style={{ backgroundColor: colors.surface }}
              >
                <Text className="text-xs font-bold text-foreground">
                  {entries.length}
                </Text>
              </View>
            </View>

            {entries.length === 0 ? (
              <Text className="px-1 pb-2 text-sm text-muted">
                {column.emptyText}
              </Text>
            ) : (
              <View className="gap-2.5">
                {entries.map((entry) => (
                  <RoomKanbanCard
                    key={entry.room.id}
                    entry={entry}
                    onPress={onRoomPress}
                  />
                ))}
              </View>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

function RoomKanbanCard({
  entry,
  onPress,
}: {
  entry: RoomStatusEntry;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const { room, status } = entry;
  const detail =
    status.kind === "ocupada"
      ? `${status.booking.professionalName} · até ${formatTime(status.booking.ends_at)}`
      : status.kind === "bloqueada"
        ? `${status.block.reason ? `${status.block.reason} · ` : ""}até ${formatTime(status.block.ends_at)}`
        : status.label.replace(/^Livre agora · /, "").replace(/^./, (c) =>
            c.toUpperCase(),
          );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${room.name}. ${status.label}. Toque para ver as salas.`}
      onPress={onPress}
      className="flex-row gap-3 rounded-[20px] border border-border bg-surface p-3.5 active:opacity-70"
    >
      <View
        className="w-1.5 rounded-full"
        style={{ backgroundColor: room.color ?? colors.primary }}
      />
      <View className="flex-1">
        <Text
          className="text-[15px] font-semibold text-foreground"
          numberOfLines={1}
        >
          {room.name}
        </Text>
        <Text className="mt-0.5 text-[13px] leading-[18px] text-muted" numberOfLines={2}>
          {detail}
        </Text>
      </View>
      <MaterialSymbol name="chevron_right" size={18} color={colors.muted} />
    </Pressable>
  );
}

function UpcomingSection({
  title,
  bookings,
  emptyText,
  nowMs,
  showRelative = false,
  onBookingPress,
}: {
  title: string;
  bookings: BookingDetailed[];
  emptyText: string;
  nowMs: number;
  showRelative?: boolean;
  onBookingPress: (booking: BookingDetailed) => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View>
      <SectionLabel>{title}</SectionLabel>
      {bookings.length === 0 ? (
        <View className="flex-row items-center gap-3 rounded-[24px] border border-border bg-surface px-5 py-4">
          <MaterialSymbol name="event_available" size={22} color={colors.muted} />
          <Text className="flex-1 text-sm text-muted">{emptyText}</Text>
        </View>
      ) : (
        <View className="gap-3">
          {bookings.map((booking) => (
            <RichBookingCard
              key={booking.id}
              booking={booking}
              nowMs={nowMs}
              showRelative={showRelative}
              onPress={() => onBookingPress(booking)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function RichBookingCard({
  booking,
  nowMs,
  showRelative,
  onPress,
}: {
  booking: BookingDetailed;
  nowMs: number;
  showRelative: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const startsMs = new Date(booking.starts_at).getTime();
  const endsMs = new Date(booking.ends_at).getTime();
  const happening = startsMs <= nowMs && endsMs > nowMs;
  const badge = !showRelative
    ? null
    : happening
      ? "Agora"
      : relativeFromNow(startsMs, nowMs);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Reserva de ${booking.professionalName}, ${booking.roomName}, ${booking.roomTypeName}, ${formatTimeRange(booking.starts_at, booking.ends_at)}${badge ? `. ${badge}` : ""}`}
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-[24px] border border-border bg-surface p-3.5 active:opacity-70"
    >
      <View
        className="w-[74px] items-center rounded-2xl px-1 py-2.5"
        style={{ backgroundColor: colors.primarySoft }}
      >
        <Text
          className="text-[15px] font-bold"
          style={{ color: colors.primary, fontVariant: ["tabular-nums"] }}
        >
          {formatTime(booking.starts_at)}
        </Text>
        <Text
          className="mt-0.5 text-xs text-muted"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          até {formatTime(booking.ends_at)}
        </Text>
      </View>

      <View
        className="self-stretch w-1.5 rounded-full"
        style={{ backgroundColor: booking.roomColor ?? colors.primary }}
      />

      <ProfileAvatar
        name={booking.professionalName}
        avatarPath={booking.professionalAvatarPath}
        size={40}
      />

      <View className="flex-1">
        <Text
          className="text-[15px] font-semibold text-foreground"
          numberOfLines={1}
        >
          {booking.professionalName}
        </Text>
        <Text className="mt-0.5 text-[13px] text-muted" numberOfLines={1}>
          {booking.roomName} · {booking.roomTypeName}
        </Text>
        {badge ? (
          <View
            className="mt-1.5 self-start rounded-full px-2 py-0.5"
            style={{
              backgroundColor: happening ? colors.primary : colors.surfaceMuted,
            }}
          >
            <Text
              className="text-[11px] font-bold"
              style={{ color: happening ? colors.onPrimary : colors.muted }}
            >
              {badge}
            </Text>
          </View>
        ) : null}
      </View>

      <MaterialSymbol name="chevron_right" size={20} color={colors.muted} />
    </Pressable>
  );
}

/** Skeleton no formato da tela nova: destaque, colunas e lista. */
function HomeSkeleton() {
  const { width } = useWindowDimensions();
  const columnWidth = Math.round((width - 40) * 0.8);
  return (
    <View className="gap-5" accessibilityLabel="Carregando">
      <View className="rounded-[28px] bg-surface-muted p-5">
        <View className="h-4 w-2/5 rounded-full bg-surface" />
        <View className="mt-4 h-8 w-3/5 rounded-full bg-surface" />
        <View className="mt-3 h-4 w-1/2 rounded-full bg-surface" />
      </View>
      <View className="flex-row gap-3 overflow-hidden">
        {[0, 1].map((i) => (
          <View
            key={i}
            className="rounded-[28px] bg-surface-muted p-3"
            style={{ width: columnWidth }}
          >
            <View className="h-5 w-1/3 rounded-full bg-surface" />
            <View className="mt-3 h-[62px] rounded-[20px] bg-surface" />
            <View className="mt-2.5 h-[62px] rounded-[20px] bg-surface" />
          </View>
        ))}
      </View>
      <View className="gap-3">
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            className="flex-row items-center gap-3 rounded-[24px] border border-border bg-surface p-3.5"
          >
            <View className="h-[58px] w-[74px] rounded-2xl bg-surface-muted" />
            <View className="h-10 w-10 rounded-full bg-surface-muted" />
            <View className="flex-1">
              <View className="h-4 w-3/5 rounded-full bg-surface-muted" />
              <View className="mt-2 h-3 w-2/5 rounded-full bg-surface-muted" />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}
