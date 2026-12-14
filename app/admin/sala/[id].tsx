import { useLocalSearchParams, useRouter } from "expo-router";

import { AdminGate } from "../../../src/components/admin/admin-ui";
import { RoomForm } from "../../../src/components/admin/room-form";
import { ErrorCard, SkeletonCards } from "../../../src/components/agenda-ui";
import { Button } from "../../../src/components/button";
import { EmptyState } from "../../../src/components/EmptyState";
import { Screen } from "../../../src/components/Screen";
import { useAdminData } from "../../../src/hooks/use-admin-data";

/** Administração → Editar sala (fase 6). */
export default function EditarSala() {
  return <AdminGate>{() => <EditarSalaContent />}</AdminGate>;
}

function EditarSalaContent() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error, retry } = useAdminData();
  const room = data?.rooms.find((r) => r.id === id);

  if (!data) {
    return (
      <Screen title="Editar sala" subtitle="Nome, modalidades e status." onBack={() => router.back()}>
        {loading ? (
          <SkeletonCards />
        ) : (
          <ErrorCard message={error ?? "Não foi possível carregar."} onRetry={() => void retry()} />
        )}
      </Screen>
    );
  }
  if (!room) {
    return (
      <Screen title="Editar sala" subtitle="Nome, modalidades e status." onBack={() => router.back()}>
        <EmptyState
          icon="meeting_room"
          title="Sala não encontrada"
          description="Ela pode já ter sido excluída. Volte à lista e confira."
        />
        <Button size="lg" className="w-full" onPress={() => router.back()}>
          Voltar às salas
        </Button>
      </Screen>
    );
  }
  return <RoomForm key={room.id} room={room} roomTypes={data.roomTypes} />;
}
