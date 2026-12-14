import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { BootScreen } from "../../src/components/BootScreen";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { Input } from "../../src/components/input";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import { traduzErroDados } from "../../src/lib/agenda-data";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import { supabase } from "../../src/lib/supabase";

/** Configurações → Nome de exibição (formulário movido do antigo Perfil). */
export default function NomeDeExibicao() {
  const router = useRouter();
  const { loading, session, profile, profileError, refreshProfile } = useAuth();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    <Screen
      title="Nome de exibição"
      subtitle="É assim que você aparece na agenda."
      onBack={() => router.back()}
    >
      {profile ? (
        <DisplayNameForm
          key={`${profile.id}-${profile.display_name}`}
          initialName={profile.display_name}
          onSaved={refreshProfile}
        />
      ) : (
        <EmptyState
          icon="badge"
          title="Perfil não carregado"
          description={
            profileError
              ? "Não foi possível carregar seu perfil. Saia e entre de novo; se continuar, fale com a administração."
              : "Um instante, carregando seu perfil…"
          }
        />
      )}
    </Screen>
  );
}

function DisplayNameForm({
  initialName,
  onSaved,
}: {
  initialName: string;
  onSaved: () => Promise<void>;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changed = name.trim() !== initialName.trim();

  async function onSave() {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Use pelo menos 2 caracteres.");
      return;
    }
    if (trimmed.length > 80) {
      setError("Use no máximo 80 caracteres.");
      return;
    }
    if (!supabase) {
      toast("Supabase não configurado", { status: "error" });
      return;
    }
    setSaving(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc("update_my_display_name", {
      p_display_name: trimmed,
    });
    if (rpcError) {
      setSaving(false);
      toast("Não foi possível salvar o nome", {
        description: traduzErroDados(rpcError),
        status: "error",
      });
      return;
    }
    await onSaved();
    setSaving(false);
    toast("Nome atualizado", { status: "success" });
    router.back();
  }

  return (
    <>
      <View className="rounded-[28px] border border-border bg-surface p-5">
        <Input
          label="Nome"
          value={name}
          onChangeText={setName}
          placeholder="Seu nome"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          error={error ?? undefined}
          reserveErrorLine
          leftIcon={({ size, color }) => (
            <MaterialSymbol name="person" size={size} color={color} />
          )}
          onSubmitEditing={() => void onSave()}
          returnKeyType="done"
        />
        <Text className="text-xs leading-4 text-muted">
          Aparece para toda a clínica na agenda compartilhada.
        </Text>
      </View>
      <Button
        size="lg"
        className="w-full"
        onPress={() => void onSave()}
        disabled={saving || !changed}
      >
        {saving ? "Salvando…" : "Salvar nome"}
      </Button>
    </>
  );
}
