import { useRouter, type Href } from "expo-router";
import { Pressable, Text, useColorScheme, View } from "react-native";

import { AdminGate } from "../../src/components/admin/admin-ui";
import { ErrorCard, SkeletonCards } from "../../src/components/agenda-ui";
import { MaterialSymbol, type MaterialSymbolName } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";
import { palette } from "../../src/lib/theme";

/**
 * Administração (fase 6): salas, modalidades, profissionais e bloqueios.
 * Só a admin ativa chega aqui — a entrada fica no Perfil (e na aba Salas)
 * e a RLS é a barreira real no banco.
 */
export default function Administracao() {
  return (
    <AdminGate>
      {() => <AdministracaoContent />}
    </AdminGate>
  );
}

function AdministracaoContent() {
  const router = useRouter();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();

  const activeRooms = data?.rooms.filter((r) => r.is_active).length ?? 0;
  const activeTypes = data?.roomTypes.filter((t) => t.is_active).length ?? 0;
  const activeProfiles = data?.profiles.filter((p) => p.status === "ativo").length ?? 0;

  const sections: {
    href: Href;
    icon: MaterialSymbolName;
    title: string;
    description: string;
    badge?: string;
  }[] = [
    {
      href: "/admin/salas",
      icon: "meeting_room",
      title: "Salas",
      description: "Cadastrar salas e ligar as modalidades que cada uma atende.",
      badge: data
        ? data.rooms.length === 0
          ? "Nenhuma ainda — comece por aqui"
          : `${activeRooms} ${activeRooms === 1 ? "ativa" : "ativas"} de ${data.rooms.length}`
        : undefined,
    },
    {
      href: "/admin/modalidades",
      icon: "category",
      title: "Modalidades",
      description: "Convencional, lúdico infantil, casal, grupo — e novas, se precisar.",
      badge: data
        ? `${activeTypes} ${activeTypes === 1 ? "ativa" : "ativas"} de ${data.roomTypes.length}`
        : undefined,
    },
    {
      href: "/admin/profissionais",
      icon: "group",
      title: "Profissionais",
      description: "Nome, papel e status de quem tem acesso. Conta nova nasce no painel do Supabase.",
      badge: data
        ? `${activeProfiles} ${activeProfiles === 1 ? "ativa" : "ativas"} de ${data.profiles.length}`
        : undefined,
    },
    {
      href: "/admin/bloqueios",
      icon: "block",
      title: "Bloqueios",
      description: "Tirar uma sala da agenda por um período: manutenção, feriado, uso externo.",
      badge: data
        ? data.blocks.length === 0
          ? "Nenhum bloqueio atual ou futuro"
          : `${data.blocks.length} ${data.blocks.length === 1 ? "bloqueio atual ou futuro" : "bloqueios atuais ou futuros"}`
        : undefined,
    },
  ];

  return (
    <Screen
      title="Administração"
      subtitle="Salas, modalidades, profissionais e bloqueios da clínica."
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
    >
      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : (
        sections.map((section) => (
          <Pressable
            key={section.title}
            accessibilityRole="button"
            accessibilityLabel={`${section.title}. ${section.description}`}
            onPress={() => router.push(section.href)}
            className="rounded-3xl bg-surface p-5 active:opacity-70"
          >
            <View className="flex-row items-center gap-3">
              <View className="h-12 w-12 items-center justify-center rounded-full bg-primary-soft">
                <MaterialSymbol name={section.icon} size={26} color={colors.primary} />
              </View>
              <View className="flex-1">
                <Text className="text-base font-bold text-foreground">
                  {section.title}
                </Text>
                <Text className="mt-0.5 text-sm leading-5 text-muted">
                  {section.description}
                </Text>
              </View>
              <MaterialSymbol name="chevron_right" size={22} color={colors.muted} />
            </View>
            {section.badge ? (
              <View className="mt-3 self-start rounded-full bg-surface-muted px-3 py-1">
                <Text className="text-xs font-medium text-muted">{section.badge}</Text>
              </View>
            ) : null}
          </Pressable>
        ))
      )}

      {data && data.rooms.length === 0 ? (
        <View className="rounded-3xl bg-primary-soft p-5">
          <Text className="text-sm font-semibold text-foreground">
            Primeiro passo: cadastrar as salas
          </Text>
          <Text className="mt-1 text-sm leading-5 text-foreground">
            Sem salas não há reserva. Cadastre cada sala e ligue as
            modalidades que ela atende — a agenda e o formulário de reserva
            liberam na hora.
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}
