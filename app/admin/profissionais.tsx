import { useRouter } from "expo-router";
import { Text, View } from "react-native";

import { AdminGate, InfoCard } from "../../src/components/admin/admin-ui";
import { ErrorCard, SkeletonCards } from "../../src/components/agenda-ui";
import { EmptyState } from "../../src/components/EmptyState";
import { GroupedCard, GroupedRow, SectionLabel } from "../../src/components/grouped";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";
import type { Profile } from "../../src/lib/types";

/**
 * Administração → Profissionais (fase 6): perfis existentes, com papel e
 * status editáveis. Conta nova não nasce no app — sem botão falso de
 * convite; o passo a passo honesto do painel do Supabase fica na tela.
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
      subtitle="Quem tem acesso à agenda."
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
          description="O perfil nasce quando a conta é criada no painel do Supabase."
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
              const papel = profile.role === "admin" ? "Administração" : "Profissional";
              const detail = [
                profile.email,
                profile.futureBookings > 0
                  ? `${profile.futureBookings} ${profile.futureBookings === 1 ? "reserva futura" : "reservas futuras"}`
                  : null,
              ]
                .filter(Boolean)
                .join("\n");
              return (
                <GroupedRow
                  key={profile.id}
                  leading={
                    <View className="h-11 w-11 items-center justify-center rounded-full bg-primary-soft">
                      <Text className="text-base font-bold text-primary">
                        {profile.display_name.trim().charAt(0).toUpperCase() || "?"}
                      </Text>
                    </View>
                  }
                  label={`${profile.display_name}${isSelf ? " (você)" : ""}`}
                  detail={detail}
                  value={`${papel} · ${profile.status === "ativo" ? "Ativa" : "Inativa"}`}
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

      <InfoCard icon="person_add">
        Conta nova não nasce no app — criar acesso exige a chave secreta do
        servidor, que nunca entra no celular. Quem administra o projeto cria
        a conta no painel do Supabase (Authentication → Users → Add user,
        &ldquo;Auto Confirm User&rdquo; ligado, senha inicial combinada). O
        perfil aparece aqui como profissional ativa; ajuste nome e papel e
        peça para ela trocar a senha em Configurações no primeiro acesso.
      </InfoCard>
    </Screen>
  );
}
