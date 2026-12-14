import { useRouter } from "expo-router";
import { View } from "react-native";

import { AdminGate } from "../../src/components/admin/admin-ui";
import { ErrorCard, SkeletonCards } from "../../src/components/agenda-ui";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { GroupedCard, GroupedRow, SectionLabel } from "../../src/components/grouped";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";

/** Administração → Modalidades (fase 6). */
export default function AdminModalidades() {
  return <AdminGate>{() => <AdminModalidadesContent />}</AdminGate>;
}

function AdminModalidadesContent() {
  const router = useRouter();
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();

  return (
    <Screen
      title="Modalidades"
      subtitle="Os atendimentos que as salas recebem."
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
    >
      <Button
        size="lg"
        className="w-full"
        onPress={() => router.push("/admin/modalidade/nova")}
      >
        Nova modalidade
      </Button>

      {loading && !data ? (
        <SkeletonCards />
      ) : error && !data ? (
        <ErrorCard message={error} onRetry={() => void retry()} />
      ) : !data || data.roomTypes.length === 0 ? (
        <EmptyState
          icon="category"
          title="Nenhuma modalidade cadastrada"
          description="Cadastre e ligue cada modalidade nas salas que a atendem."
        />
      ) : (
        <View>
          <SectionLabel>
            {data.roomTypes.length === 1
              ? "1 modalidade"
              : `${data.roomTypes.length} modalidades`}
          </SectionLabel>
          <GroupedCard>
            {data.roomTypes.map((type) => {
              const detail = [
                type.description,
                type.roomCount === 0
                  ? "Nenhuma sala atende ainda — ligue nas salas"
                  : `Atendida em ${type.roomCount} ${type.roomCount === 1 ? "sala" : "salas"}`,
                type.futureBookings > 0
                  ? `${type.futureBookings} ${type.futureBookings === 1 ? "reserva futura" : "reservas futuras"}`
                  : null,
              ]
                .filter(Boolean)
                .join("\n");
              return (
                <GroupedRow
                  key={type.id}
                  icon="category"
                  label={type.name}
                  detail={detail}
                  value={type.is_active ? "Ativa" : "Inativa"}
                  chevron
                  accessibilityLabel={`${type.name}, ${type.is_active ? "ativa" : "inativa"}. Editar modalidade`}
                  onPress={() =>
                    router.push({
                      pathname: "/admin/modalidade/[id]",
                      params: { id: type.id },
                    })
                  }
                />
              );
            })}
          </GroupedCard>
        </View>
      )}
    </Screen>
  );
}
