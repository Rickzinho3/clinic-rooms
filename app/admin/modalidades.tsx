import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View, Text } from "react-native";

import { AdminGate } from "../../src/components/admin/admin-ui";
import { NewRoomTypeModal } from "../../src/components/admin/new-room-type-modal";
import { ErrorCard, SkeletonCards } from "../../src/components/agenda-ui";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { GroupedCard, GroupedRow, SectionLabel } from "../../src/components/grouped";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { useAppTheme } from "../../src/lib/theme-provider";

/** Administração → Modalidades (fase 6). */
export default function AdminModalidades() {
  return <AdminGate>{() => <AdminModalidadesContent />}</AdminGate>;
}

function AdminModalidadesContent() {
  const router = useRouter();
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();
  const [newRoomTypeOpen, setNewRoomTypeOpen] = useState(false);
  const { colors } = useAppTheme();

  return (
    <Screen
      title="Modalidades"
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
    >
            <Pressable
        accessibilityRole="button"
        accessibilityLabel="Voltar"
        // onPress={onBack}
        onPress={() => setNewRoomTypeOpen(true)}
        className="absolute right-0 top-[-72] flex-row w-30 gap-1 px-2 h-11 items-center rounded-full border border-border bg-surface active:opacity-70"
      >
        <MaterialSymbol
          name="add"
          size={30}
          style={{ color: colors.foreground }}
        />
        <Text className="text-foreground">Adicionar</Text>
      </Pressable>
      {/* <Button
        size="lg"
        className="w-full"
        onPress={() => router.push("/admin/modalidade/nova")}
      >
        Nova modalidade
      </Button> */}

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
      <NewRoomTypeModal
        open={newRoomTypeOpen}
        onClose={() => setNewRoomTypeOpen(false)}
        onCreated={() => void refresh()}
      />
    </Screen>
  );
}
