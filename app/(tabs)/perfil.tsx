import { Text, View } from "react-native";

import { Button } from "../../src/components/button";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import { useAuth } from "../../src/lib/auth";
import { APP_NAME, APP_VERSION, CLINIC_TIME_ZONE } from "../../src/lib/config";

export default function Perfil() {
  const { profile, profileError, session, signOut } = useAuth();

  async function onSignOut() {
    await signOut();
    toast("Você saiu da conta", { status: "info" });
  }

  const papel =
    profile?.role === "admin"
      ? "Administração"
      : profile?.role === "profissional"
        ? "Profissional"
        : "—";

  return (
    <Screen title="Perfil" subtitle="Sua conta no Entre Salas.">
      <View className="items-center rounded-3xl bg-surface px-6 py-8">
        <View className="h-16 w-16 items-center justify-center rounded-full bg-primary-soft">
          <MaterialSymbol name="person" size={34} filled />
        </View>
        <Text className="mt-3 text-lg font-semibold text-foreground">
          {profile?.display_name ?? session?.user.email ?? "—"}
        </Text>
        <Text className="mt-0.5 text-sm text-muted">
          {profile?.email ?? session?.user.email ?? ""}
        </Text>
        <View className="mt-3 rounded-full bg-surface-muted px-3 py-1">
          <Text className="text-xs font-medium text-muted">{papel}</Text>
        </View>
        {profileError ? (
          <Text className="mt-4 text-center text-xs leading-5 text-muted">
            Perfil do banco ainda não carregou ({profileError}). Se a
            migration acabou de ser aplicada, saia e entre de novo.
          </Text>
        ) : null}
      </View>

      <View className="rounded-3xl bg-surface p-5">
        <Text className="text-sm text-muted">Fuso da clínica</Text>
        <Text className="mt-0.5 text-base font-medium text-foreground">
          {CLINIC_TIME_ZONE}
        </Text>
        <Text className="mt-4 text-sm text-muted">Versão do app</Text>
        <Text className="mt-0.5 text-base font-medium text-foreground">
          {APP_NAME} {APP_VERSION}
        </Text>
      </View>

      <Button variant="outline" size="lg" onPress={onSignOut}>
        Sair da conta
      </Button>
    </Screen>
  );
}
