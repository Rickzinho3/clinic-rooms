import { AdminGate } from "../../../src/components/admin/admin-ui";
import { RoomForm } from "../../../src/components/admin/room-form";
import { ErrorCard, SkeletonCards } from "../../../src/components/agenda-ui";
import { Screen } from "../../../src/components/Screen";
import { useAdminData } from "../../../src/hooks/use-admin-data";
import { useRouter } from "expo-router";

/** Administração → Nova sala (fase 6). */
export default function NovaSala() {
  return <AdminGate>{() => <NovaSalaContent />}</AdminGate>;
}

function NovaSalaContent() {
  const router = useRouter();
  const { data, loading, error, retry } = useAdminData();

  if (!data) {
    return (
      <Screen title="Nova sala" subtitle="Cadastre a sala e ligue as modalidades." onBack={() => router.back()}>
        {loading ? (
          <SkeletonCards />
        ) : (
          <ErrorCard message={error ?? "Não foi possível carregar."} onRetry={() => void retry()} />
        )}
      </Screen>
    );
  }
  return <RoomForm roomTypes={data.roomTypes} />;
}
