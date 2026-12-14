import { useLocalSearchParams, useRouter } from "expo-router";

import { AdminGate } from "../../../src/components/admin/admin-ui";
import { RoomTypeForm } from "../../../src/components/admin/room-type-form";
import { ErrorCard, SkeletonCards } from "../../../src/components/agenda-ui";
import { Button } from "../../../src/components/button";
import { EmptyState } from "../../../src/components/EmptyState";
import { Screen } from "../../../src/components/Screen";
import { useAdminData } from "../../../src/hooks/use-admin-data";

/** Administração → Editar modalidade (fase 6). */
export default function EditarModalidade() {
  return <AdminGate>{() => <EditarModalidadeContent />}</AdminGate>;
}

function EditarModalidadeContent() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error, retry } = useAdminData();
  const roomType = data?.roomTypes.find((t) => t.id === id);

  if (!data) {
    return (
      <Screen title="Editar modalidade" subtitle="Nome, descrição e status." onBack={() => router.back()}>
        {loading ? (
          <SkeletonCards />
        ) : (
          <ErrorCard message={error ?? "Não foi possível carregar."} onRetry={() => void retry()} />
        )}
      </Screen>
    );
  }
  if (!roomType) {
    return (
      <Screen title="Editar modalidade" subtitle="Nome, descrição e status." onBack={() => router.back()}>
        <EmptyState
          icon="category"
          title="Modalidade não encontrada"
          description="Ela pode já ter sido excluída. Volte à lista e confira."
        />
        <Button size="lg" className="w-full" onPress={() => router.back()}>
          Voltar às modalidades
        </Button>
      </Screen>
    );
  }
  return (
    <RoomTypeForm key={roomType.id} roomType={roomType} nextSortOrder={roomType.sort_order} />
  );
}
