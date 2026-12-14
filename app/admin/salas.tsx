import { useRouter } from "expo-router";
import { Pressable, Text, useColorScheme, View } from "react-native";

import { ActivePill, AdminGate } from "../../src/components/admin/admin-ui";
import { Chip, ErrorCard, RoomDot, SkeletonCards } from "../../src/components/agenda-ui";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";
import { palette } from "../../src/lib/theme";

/** Administração → Salas (fase 6): lista com ativas/inativas e cadastro. */
export default function AdminSalas() {
  return <AdminGate>{() => <AdminSalasContent />}</AdminGate>;
}

function AdminSalasContent() {
  const router = useRouter();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();

  return (
    <Screen
      title="Salas"
      subtitle="Cadastre as salas e ligue as modalidades que cada uma atende."
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
    >
      <Button
        size="lg"
        className="w-full"
        onPress={() => router.push("/admin/sala/nova")}
      >
        Nova sala
      </Button>

      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : !data || data.rooms.length === 0 ? (
        <EmptyState
          icon="door_open"
          title="Nenhuma sala cadastrada ainda"
          description="Toque em Nova sala, dê um nome e ligue as modalidades que ela atende. Assim que existir sala ativa com modalidade, a agenda e as reservas liberam."
        />
      ) : (
        data.rooms.map((room) => (
          <Pressable
            key={room.id}
            accessibilityRole="button"
            accessibilityLabel={`${room.name}, ${room.is_active ? "ativa" : "inativa"}. Editar sala`}
            onPress={() =>
              router.push({ pathname: "/admin/sala/[id]", params: { id: room.id } })
            }
            className={`rounded-3xl bg-surface p-5 active:opacity-70 ${room.is_active ? "" : "opacity-70"}`}
          >
            <View className="flex-row items-center gap-2.5">
              <RoomDot color={room.color} />
              <Text className="flex-1 text-base font-bold text-foreground">
                {room.name}
              </Text>
              <ActivePill active={room.is_active} />
              <MaterialSymbol name="chevron_right" size={22} color={colors.muted} />
            </View>
            {room.description ? (
              <Text className="mt-1.5 text-sm leading-5 text-muted">
                {room.description}
              </Text>
            ) : null}
            {room.capacity ? (
              <Text className="mt-1 text-xs text-muted">
                Capacidade: {room.capacity}{" "}
                {room.capacity === 1 ? "pessoa" : "pessoas"}
              </Text>
            ) : null}
            {room.roomTypes.length > 0 ? (
              <View className="mt-3 flex-row flex-wrap gap-1.5">
                {room.roomTypes.map((type) => (
                  <Chip
                    key={type.id}
                    label={type.is_active ? type.name : `${type.name} (inativa)`}
                    soft={type.is_active}
                  />
                ))}
              </View>
            ) : (
              <Text className="mt-3 text-xs leading-4 text-muted">
                Sem modalidades ligadas — esta sala ainda não aparece para
                reserva. Toque para ligar.
              </Text>
            )}
            {room.futureBookings > 0 ? (
              <Text className="mt-3 text-xs text-muted">
                {room.futureBookings}{" "}
                {room.futureBookings === 1
                  ? "reserva confirmada futura"
                  : "reservas confirmadas futuras"}
              </Text>
            ) : null}
          </Pressable>
        ))
      )}
    </Screen>
  );
}
