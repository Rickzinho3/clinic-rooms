import { useLocalSearchParams, useRouter } from "expo-router";

import { AdminGate } from "../../../src/components/admin/admin-ui";
import { ProfileForm } from "../../../src/components/admin/profile-form";
import { ErrorCard, SkeletonCards } from "../../../src/components/agenda-ui";
import { Button } from "../../../src/components/button";
import { EmptyState } from "../../../src/components/EmptyState";
import { Screen } from "../../../src/components/Screen";
import { useAdminData } from "../../../src/hooks/use-admin-data";
import type { Profile } from "../../../src/lib/types";

/** Administração → Editar profissional (fase 6). */
export default function EditarProfissional() {
  return (
    <AdminGate>
      {(profile) => <EditarProfissionalContent currentUser={profile} />}
    </AdminGate>
  );
}

function EditarProfissionalContent({ currentUser }: { currentUser: Profile }) {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error, retry } = useAdminData();
  const profile = data?.profiles.find((p) => p.id === id);

  if (!data) {
    return (
      <Screen title="Profissional" subtitle="Nome, papel e status do acesso." onBack={() => router.back()}>
        {loading ? (
          <SkeletonCards />
        ) : (
          <ErrorCard message={error ?? "Não foi possível carregar."} onRetry={() => void retry()} />
        )}
      </Screen>
    );
  }
  if (!profile) {
    return (
      <Screen title="Profissional" subtitle="Nome, papel e status do acesso." onBack={() => router.back()}>
        <EmptyState
          icon="person"
          title="Perfil não encontrado"
          description="Ele pode já ter sido removido. Volte à lista e confira."
        />
        <Button size="lg" className="w-full" onPress={() => router.back()}>
          Voltar às profissionais
        </Button>
      </Screen>
    );
  }
  return (
    <ProfileForm
      key={profile.id}
      profile={profile}
      profiles={data.profiles}
      currentUser={currentUser}
    />
  );
}
