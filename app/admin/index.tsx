import { useRouter, type Href } from "expo-router";
import { Text, View } from "react-native";

import { AdminGate } from "../../src/components/admin/admin-ui";
import { ErrorCard, SkeletonCards } from "../../src/components/agenda-ui";
import { GroupedCard, GroupedRow } from "../../src/components/grouped";
import type { MaterialSymbolName } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";

/**
 * Administração (fase 6): salas, modalidades, profissionais e bloqueios.
 * Só a admin ativa chega aqui — a entrada fica nas Configurações (e na aba Salas)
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
      description: "Cadastro e modalidades de cada sala",
      badge: data
        ? data.rooms.length === 0
          ? "Nenhuma ainda"
          : `${activeRooms} ${activeRooms === 1 ? "ativa" : "ativas"} de ${data.rooms.length}`
        : undefined,
    },
    {
      href: "/admin/modalidades",
      icon: "category",
      title: "Modalidades",
      description: "Convencional, lúdico, casal, grupo…",
      badge: data
        ? `${activeTypes} ${activeTypes === 1 ? "ativa" : "ativas"} de ${data.roomTypes.length}`
        : undefined,
    },
    {
      href: "/admin/profissionais",
      icon: "group",
      title: "Profissionais",
      description: "Quem tem acesso à agenda",
      badge: data
        ? `${activeProfiles} ${activeProfiles === 1 ? "ativa" : "ativas"} de ${data.profiles.length}`
        : undefined,
    },
    {
      href: "/admin/bloqueios",
      icon: "block",
      title: "Bloqueios",
      description: "Sala fora da agenda por um período",
      badge: data
        ? data.blocks.length === 0
          ? "Nenhum"
          : `${data.blocks.length} ${data.blocks.length === 1 ? "bloqueio atual ou futuro" : "bloqueios atuais ou futuros"}`
        : undefined,
    },
  ];

  return (
    <Screen
      title="Administração"
      subtitle="O que a clínica usa, num lugar só."
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
    >
      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : (
        <GroupedCard>
          {sections.map((section) => (
            <GroupedRow
              key={section.title}
              icon={section.icon}
              label={section.title}
              detail={section.description}
              value={section.badge}
              chevron
              accessibilityLabel={`${section.title}. ${section.description}`}
              onPress={() => router.push(section.href)}
            />
          ))}
        </GroupedCard>
      )}

      {data && data.rooms.length === 0 ? (
        <View className="rounded-[24px] bg-primary-soft p-5">
          <Text className="text-sm font-semibold text-foreground">
            Primeiro passo: cadastrar as salas
          </Text>
          <Text className="mt-1 text-sm leading-5 text-foreground">
            Sem sala não há reserva. Cadastre e ligue as modalidades — a
            agenda libera na hora.
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}
