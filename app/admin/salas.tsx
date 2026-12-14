import { useRouter } from "expo-router";
import { View } from "react-native";

import { AdminGate } from "../../src/components/admin/admin-ui";
import { ErrorCard, RoomDot, SkeletonCards } from "../../src/components/agenda-ui";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { GroupedCard, GroupedRow, SectionLabel } from "../../src/components/grouped";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";

/** Administração → Salas (fase 6): lista com ativas/inativas e cadastro. */
export default function AdminSalas() {
  return <AdminGate>{() => <AdminSalasContent />}</AdminGate>;
}

function AdminSalasContent() {
  const router = useRouter();
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();

  return (
    <Screen
      title="Salas"
      subtitle="Cadastro e modalidades de cada sala."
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
          description="Toque em Nova sala e ligue as modalidades que ela atende. A agenda libera na hora."
        />
      ) : (
        <View>
          <SectionLabel>
            {data.rooms.length === 1 ? "1 sala" : `${data.rooms.length} salas`}
          </SectionLabel>
          <GroupedCard>
            {data.rooms.map((room) => {
              const detail = [
                room.description,
                room.roomTypes.length > 0
                  ? room.roomTypes
                      .map((type) => (type.is_active ? type.name : `${type.name} (inativa)`))
                      .join(" · ")
                  : "Sem modalidades ligadas — não aparece para reserva",
                room.capacity
                  ? `Capacidade: ${room.capacity} ${room.capacity === 1 ? "pessoa" : "pessoas"}`
                  : null,
                room.futureBookings > 0
                  ? `${room.futureBookings} ${room.futureBookings === 1 ? "reserva futura" : "reservas futuras"}`
                  : null,
              ]
                .filter(Boolean)
                .join("\n");
              return (
                <GroupedRow
                  key={room.id}
                  leading={
                    <View className="w-6 items-center">
                      <RoomDot color={room.color} />
                    </View>
                  }
                  label={room.name}
                  detail={detail}
                  value={room.is_active ? "Ativa" : "Inativa"}
                  chevron
                  accessibilityLabel={`${room.name}, ${room.is_active ? "ativa" : "inativa"}. Editar sala`}
                  onPress={() =>
                    router.push({ pathname: "/admin/sala/[id]", params: { id: room.id } })
                  }
                />
              );
            })}
          </GroupedCard>
        </View>
      )}
    </Screen>
  );
}
