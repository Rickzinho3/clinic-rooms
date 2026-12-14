import { useRouter } from "expo-router";
import { Pressable, Text, useColorScheme, View } from "react-native";

import { ActivePill, AdminGate } from "../../src/components/admin/admin-ui";
import { ErrorCard, SkeletonCards } from "../../src/components/agenda-ui";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { useAdminData } from "../../src/hooks/use-admin-data";
import { palette } from "../../src/lib/theme";

/** Administração → Modalidades (fase 6). */
export default function AdminModalidades() {
  return <AdminGate>{() => <AdminModalidadesContent />}</AdminGate>;
}

function AdminModalidadesContent() {
  const router = useRouter();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const { data, loading, refreshing, error, refresh, retry } = useAdminData();

  return (
    <Screen
      title="Modalidades"
      subtitle="Os tipos de atendimento que as salas podem receber."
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
          description="Cadastre as modalidades de atendimento e depois ligue cada uma nas salas que a atendem."
        />
      ) : (
        data.roomTypes.map((type) => (
          <Pressable
            key={type.id}
            accessibilityRole="button"
            accessibilityLabel={`${type.name}, ${type.is_active ? "ativa" : "inativa"}. Editar modalidade`}
            onPress={() =>
              router.push({
                pathname: "/admin/modalidade/[id]",
                params: { id: type.id },
              })
            }
            className={`rounded-3xl bg-surface p-5 active:opacity-70 ${type.is_active ? "" : "opacity-70"}`}
          >
            <View className="flex-row items-center gap-2.5">
              <MaterialSymbol name="category" size={22} color={colors.primary} />
              <Text className="flex-1 text-base font-bold text-foreground">
                {type.name}
              </Text>
              <ActivePill active={type.is_active} />
              <MaterialSymbol name="chevron_right" size={22} color={colors.muted} />
            </View>
            {type.description ? (
              <Text className="mt-1.5 text-sm leading-5 text-muted">
                {type.description}
              </Text>
            ) : null}
            <Text className="mt-2 text-xs text-muted">
              {type.roomCount === 0
                ? "Nenhuma sala atende esta modalidade ainda — ligue nas salas."
                : `Atendida em ${type.roomCount} ${type.roomCount === 1 ? "sala" : "salas"}.`}
              {type.futureBookings > 0
                ? ` ${type.futureBookings} ${type.futureBookings === 1 ? "reserva futura" : "reservas futuras"}.`
                : ""}
            </Text>
          </Pressable>
        ))
      )}
    </Screen>
  );
}
