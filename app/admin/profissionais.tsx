import { useRouter } from "expo-router";
import { View } from "react-native";

import { AdminGate, InfoCard } from "../../src/components/admin/admin-ui";
import { ErrorCard, SkeletonCards } from "../../src/components/agenda-ui";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { GradientName } from "../../src/components/GradientName";
import { GroupedCard, GroupedRow, SectionLabel } from "../../src/components/grouped";
import { ProfileAvatar } from "../../src/components/ProfileAvatar";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";
import { roleLabel, type Profile } from "../../src/lib/types";

/**
 * Administração → Profissionais: perfis existentes, com papel e status
 * editáveis, e cadastro de nova profissional pelo app (Edge Function
 * `criar-profissional`, que valida a admin no servidor).
 */
export default function AdminProfissionais() {
  return (
    <AdminGate>
      {(profile) => <AdminProfissionaisContent currentUser={profile} />}
    </AdminGate>
  );
}

function AdminProfissionaisContent({ currentUser }: { currentUser: Profile }) {
  const router = useRouter();
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();

  return (
    <Screen
      title="Profissionais"
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
    >
      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : !data || data.profiles.length === 0 ? (
        <EmptyState
          icon="group"
          title="Nenhum perfil encontrado"
          description="Cadastre a primeira profissional pelo botão abaixo."
        />
      ) : (
        <View>
          <SectionLabel>
            {data.profiles.length === 1
              ? "1 profissional"
              : `${data.profiles.length} profissionais`}
          </SectionLabel>
          <GroupedCard>
            {data.profiles.map((profile) => {
              const isSelf = profile.id === currentUser.id;
              const papel = roleLabel(profile.role);
              const isDeveloper = profile.role === "desenvolvedor";
              const detail = [
                profile.email,
                isDeveloper
                  ? "Desenvolvedor"
                  : profile.futureBookings > 0
                    ? `${profile.futureBookings} ${profile.futureBookings === 1 ? "reserva futura" : "reservas futuras"}`
                    : null,
              ]
                .filter(Boolean)
                .join("\n");
              return (
                <GroupedRow
                  key={profile.id}
                  leading={
                    <ProfileAvatar
                      name={profile.display_name}
                      avatarPath={profile.avatar_path}
                      size={44}
                    />
                  }
                  label={`${profile.display_name}${isSelf ? " (você)" : ""}`}
                  labelNode={
                    isDeveloper ? (
                      <GradientName
                        name={profile.display_name}
                        suffix={isSelf ? " (você)" : undefined}
                      />
                    ) : undefined
                  }
                  detail={detail}
                  // value={`${papel} · ${profile.status === "ativo" ? "Ativa" : "Inativa"}`}
                  chevron
                  accessibilityLabel={`${profile.display_name}, ${papel.toLowerCase()}, ${profile.status}. Editar`}
                  onPress={() =>
                    router.push({
                      pathname: "/admin/profissional/[id]",
                      params: { id: profile.id },
                    })
                  }
                />
              );
            })}
          </GroupedCard>
        </View>
      )}

      <Button
        size="lg"
        className="w-full"
        onPress={() => router.push("/admin/profissional/nova")}
      >
        Nova profissional
      </Button>
      {/* <InfoCard icon="person_add">
        O cadastro cria a conta e o perfil de uma vez, pelo servidor do
        Supabase — a chave secreta nunca entra no celular. Combine a senha
        inicial com a profissional e peça para ela trocar em Configurações
        no primeiro acesso.
      </InfoCard> */}
    </Screen>
  );
}
