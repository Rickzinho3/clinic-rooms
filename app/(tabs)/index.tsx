import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, Text, View, type ViewInstance } from "react-native";

import {
  BookingRow,
  ErrorCard,
  NoRoomsState,
  SkeletonCards,
} from "../../src/components/agenda-ui";
import { BookingDetailSheet } from "../../src/components/booking-detail-sheet";
import { Button } from "../../src/components/button";
import { GradientName } from "../../src/components/GradientName";
import { GroupedCard, SectionLabel } from "../../src/components/grouped";
import { MaterialSymbol, type MaterialSymbolName } from "../../src/components/MaterialSymbol";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
} from "../../src/components/menu";
import { ProfileAvatar } from "../../src/components/ProfileAvatar";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import { useAgendaData } from "../../src/hooks/use-agenda-data";
import { useUnreadNotifications } from "../../src/hooks/use-unread-notifications";
import type { BookingDetailed } from "../../src/lib/agenda-data";
import { bookingsOnDay, roomStatusNow } from "../../src/lib/availability";
import { useAuth } from "../../src/lib/auth";
import { addDays, dayRangeUtc, formatDayLong, todayKey } from "../../src/lib/dates";
import { useAppTheme } from "../../src/lib/theme-provider";
import { roleLabel } from "../../src/lib/types";

/**
 * Início (fases 3–4): ocupação de agora, próximas reservas e nova
 * reserva. Os Avisos moram aqui desde a 0.16.0, atrás do botão do
 * canto superior direito (com selo de não lidos).
 */
export default function Dashboard() {
  const { profile, session, signOut } = useAuth();
  const router = useRouter();
  const { colors } = useAppTheme();
  const [selectedBooking, setSelectedBooking] =
    useState<BookingDetailed | null>(null);
  // Menu do perfil no canto superior esquerdo (1.1.0), oposto aos avisos.
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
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
  const statuses = data
    ? data.rooms.map((room) =>
        roomStatusNow(room.id, data.bookings, data.blocks, now),
      )
    : [];
  const livres = statuses.filter((s) => s.kind === "livre").length;
  const ocupadas = statuses.filter((s) => s.kind === "ocupada").length;
  const bloqueadas = statuses.filter((s) => s.kind === "bloqueada").length;

  const upcomingToday = data
    ? bookingsOnDay(data.bookings, today).filter(
        (b) => new Date(b.ends_at).getTime() > now.getTime(),
      )
    : [];
  const upcomingTomorrow = data ? bookingsOnDay(data.bookings, tomorrow) : [];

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
      {/* <Button size="lg" className="w-full" onPress={() => router.push("/reserva/nova")}>
        Nova reserva
      </Button> */}

      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : !data || data.rooms.length === 0 ? (
        <NoRoomsState />
      ) : (
        <>
          <View>
            <SectionLabel>Salas agora</SectionLabel>
            <View className="flex-row gap-3">
              <StatusCount
                icon="door_open"
                value={livres}
                label={livres === 1 ? "livre agora" : "livres agora"}
                color={colors.primary}
              />
              <StatusCount
                icon="event_busy"
                value={ocupadas}
                label={ocupadas === 1 ? "ocupada agora" : "ocupadas agora"}
                color={colors.accentStrong}
              />
              <StatusCount
                icon="block"
                value={bloqueadas}
                label={bloqueadas === 1 ? "bloqueada" : "bloqueadas"}
                color={colors.muted}
              />
            </View>
          </View>

          <UpcomingSection
            title="Ainda hoje"
            bookings={upcomingToday.slice(0, 5)}
            emptyText="Nada mais hoje."
            onBookingPress={setSelectedBooking}
          />
          <UpcomingSection
            title="Amanhã"
            bookings={upcomingTomorrow.slice(0, 5)}
            emptyText="Nada amanhã, por enquanto."
            onBookingPress={setSelectedBooking}
          />
        </>
      )}

      <View className="flex-row gap-3">
        <Shortcut
          icon="calendar_month"
          title="Agenda"
          description="Dia e semana"
          onPress={() => router.push("/agenda")}
        />
        <Shortcut
          icon="meeting_room"
          title="Salas"
          description="Quem está onde"
          onPress={() => router.push("/salas")}
        />
      </View>

      <BookingDetailSheet
        booking={selectedBooking}
        onClose={() => setSelectedBooking(null)}
        onChanged={() => void refresh()}
      />
    </Screen>
  );
}

function StatusCount({
  icon,
  value,
  label,
  color,
}: {
  icon: MaterialSymbolName;
  value: number;
  label: string;
  color: string;
}) {
  return (
    <View className="flex-1 items-center rounded-[24px] border border-border bg-surface px-2 py-4">
      <MaterialSymbol name={icon} size={24} color={color} />
      <Text className="mt-1.5 text-2xl font-bold text-foreground">{value}</Text>
      <Text className="mt-0.5 text-center text-xs text-muted">{label}</Text>
    </View>
  );
}

function UpcomingSection({
  title,
  bookings,
  emptyText,
  onBookingPress,
}: {
  title: string;
  bookings: BookingDetailed[];
  emptyText: string;
  onBookingPress: (booking: BookingDetailed) => void;
}) {
  return (
    <View>
      <SectionLabel>{title}</SectionLabel>
      {bookings.length === 0 ? (
        <View className="rounded-[24px] border border-border bg-surface px-5 py-4">
          <Text className="text-sm text-muted">{emptyText}</Text>
        </View>
      ) : (
        <GroupedCard>
          {bookings.map((booking) => (
            <BookingRow
              key={booking.id}
              booking={booking}
              grouped
              onPress={() => onBookingPress(booking)}
            />
          ))}
        </GroupedCard>
      )}
    </View>
  );
}

function Shortcut({
  icon,
  title,
  description,
  onPress,
}: {
  icon: MaterialSymbolName;
  title: string;
  description: string;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      className="flex-1 rounded-[24px] border border-border bg-surface p-4 active:opacity-70"
    >
      <MaterialSymbol name={icon} size={26} color={colors.primary} />
      <Text className="mt-2 text-base font-semibold text-foreground">{title}</Text>
      <Text className="mt-0.5 text-xs leading-4 text-muted">{description}</Text>
    </Pressable>
  );
}
