import { useRouter, useTheme } from "expo-router";
import { useState } from "react";
import { Pressable, View, Text } from "react-native";

import { AdminGate } from "../../src/components/admin/admin-ui";
import { NewRoomModal } from "../../src/components/admin/new-room-modal";
import { ErrorCard, RoomDot, SkeletonCards } from "../../src/components/agenda-ui";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { GroupedCard, GroupedRow, SectionLabel } from "../../src/components/grouped";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { useAppTheme } from "../../src/lib/theme-provider";

/** Administração → Salas (fase 6): lista com ativas/inativas e cadastro. */
export default function AdminSalas() {
  return <AdminGate>{() => <AdminSalasContent />}</AdminGate>;
}

function AdminSalasContent() {
  const router = useRouter();
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();
  const { colors } = useAppTheme()
  const [newRoomOpen, setNewRoomOpen] = useState(false);

  return (
    <Screen
      title="Salas"
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Voltar"
        // onPress={onBack}
        onPress={() => setNewRoomOpen(true)}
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
        onPress={() => setNewRoomOpen(true)}
      >
        Nova sala
      </Button> */}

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
      <NewRoomModal
        open={newRoomOpen}
        onClose={() => setNewRoomOpen(false)}
        onCreated={() => void refresh()}
      />
    </Screen>
  );
}
