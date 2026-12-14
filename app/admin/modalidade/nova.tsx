import { useRouter } from "expo-router";

import { AdminGate } from "../../../src/components/admin/admin-ui";
import { RoomTypeForm } from "../../../src/components/admin/room-type-form";
import { ErrorCard, SkeletonCards } from "../../../src/components/agenda-ui";
import { Screen } from "../../../src/components/Screen";
import { useAdminData } from "../../../src/hooks/use-admin-data";

/** Administração → Nova modalidade (fase 6). */
export default function NovaModalidade() {
  return <AdminGate>{() => <NovaModalidadeContent />}</AdminGate>;
}

function NovaModalidadeContent() {
  const router = useRouter();
  const { data, loading, error, retry } = useAdminData();

  if (!data) {
    return (
      <Screen title="Nova modalidade" subtitle="Depois, ligue nas salas que a atendem." onBack={() => router.back()}>
        {loading ? (
          <SkeletonCards />
        ) : (
          <ErrorCard message={error ?? "Não foi possível carregar."} onRetry={() => void retry()} />
        )}
      </Screen>
    );
  }
  const nextSortOrder =
    data.roomTypes.reduce((max, t) => Math.max(max, t.sort_order), 0) + 1;
  return <RoomTypeForm nextSortOrder={nextSortOrder} />;
}
