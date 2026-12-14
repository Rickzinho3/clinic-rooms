import { useRouter } from "expo-router";
import { Pressable, Text, useColorScheme, View } from "react-native";

import { ActivePill, AdminGate, InfoCard } from "../../src/components/admin/admin-ui";
import { ErrorCard, SkeletonCards } from "../../src/components/agenda-ui";
import { EmptyState } from "../../src/components/EmptyState";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";
import { palette } from "../../src/lib/theme";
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
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();

  return (
    <Screen
      title="Profissionais"
      subtitle="Quem tem acesso à agenda, com papel e status."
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
          description="Os perfis nascem automaticamente quando a conta é criada no painel do Supabase. Se a conta já existe e não aparece aqui, fale com quem administra o projeto."
        />
      ) : (
        data.profiles.map((profile) => {
          const isSelf = profile.id === currentUser.id;
          return (
            <Pressable
              key={profile.id}
              accessibilityRole="button"
              accessibilityLabel={`${profile.display_name}, ${profile.role === "admin" ? "administração" : "profissional"}, ${profile.status}. Editar`}
              onPress={() =>
                router.push({
                  pathname: "/admin/profissional/[id]",
                  params: { id: profile.id },
                })
              }
              className={`rounded-3xl bg-surface p-5 active:opacity-70 ${profile.status === "ativo" ? "" : "opacity-70"}`}
            >
              <View className="flex-row items-center gap-3">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-primary-soft">
                  <MaterialSymbol name="person" size={24} color={colors.primary} filled />
                </View>
                <View className="flex-1">
                  <Text className="text-base font-bold text-foreground">
                    {profile.display_name}
                    {isSelf ? " (você)" : ""}
                  </Text>
                  <Text className="mt-0.5 text-sm text-muted">{profile.email}</Text>
                </View>
                <MaterialSymbol name="chevron_right" size={22} color={colors.muted} />
              </View>
              <View className="mt-3 flex-row items-center gap-2">
                <View className="rounded-full bg-surface-muted px-3 py-1">
                  <Text className="text-xs font-medium text-muted">
                    {profile.role === "admin" ? "Administração" : "Profissional"}
                  </Text>
                </View>
                <ActivePill active={profile.status === "ativo"} />
                {profile.futureBookings > 0 ? (
                  <Text className="text-xs text-muted">
                    {profile.futureBookings}{" "}
                    {profile.futureBookings === 1
                      ? "reserva futura"
                      : "reservas futuras"}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })
      )}

      <InfoCard icon="person_add">
        Conta nova não é criada pelo app: com o cadastro público desligado,
        criar acesso exige a chave secreta do servidor, que nunca entra no
        celular. Para dar acesso a uma profissional nova, quem administra o
        projeto cria a conta no painel do Supabase (Authentication → Users →
        Add user, com &ldquo;Auto Confirm User&rdquo; ligado e uma senha
        inicial combinada com ela). O perfil nasce automático aqui, como
        profissional ativa — depois é só ajustar nome e papel nesta tela, e
        peça para ela trocar a senha no Perfil logo no primeiro acesso.
      </InfoCard>
    </Screen>
  );
}
