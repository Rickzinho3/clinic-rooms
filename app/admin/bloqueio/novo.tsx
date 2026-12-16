import { useRouter } from "expo-router";

import { AdminGate } from "../../../src/components/admin/admin-ui";
import { BlockForm } from "../../../src/components/admin/block-form";
import { ErrorCard, SkeletonCards } from "../../../src/components/agenda-ui";
import { Screen } from "../../../src/components/Screen";
import { useAdminData } from "../../../src/hooks/use-admin-data";
import type { Profile } from "../../../src/lib/types";

/** Administração → Novo bloqueio (fase 6). */
export default function NovoBloqueio() {
  return (
    <AdminGate>
      {(profile) => <NovoBloqueioContent currentUser={profile} />}
    </AdminGate>
  );
}

function NovoBloqueioContent({ currentUser }: { currentUser: Profile }) {
  const router = useRouter();
  const { data, loading, error, refresh, retry } = useAdminData();

  if (!data) {
    return (
      <Screen title="Novo bloqueio" onBack={() => router.back()}>
        {loading ? (
          <SkeletonCards />
        ) : (
          <ErrorCard message={error ?? "Não foi possível carregar."} onRetry={() => void retry()} />
        )}
      </Screen>
    );
  }
  return (
    <BlockForm
      rooms={data.rooms}
      currentUser={currentUser}
      onRoomCreated={() => void refresh()}
    />
  );
}
