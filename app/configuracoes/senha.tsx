import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, useColorScheme, View } from "react-native";

import { BootScreen } from "../../src/components/BootScreen";
import { Button } from "../../src/components/button";
import { Input } from "../../src/components/input";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import { supabase } from "../../src/lib/supabase";
import { palette } from "../../src/lib/theme";

/** Configurações → Senha (formulário movido do antigo Perfil). */
export default function Senha() {
  const router = useRouter();
  const { loading, session } = useAuth();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    <Screen
      title="Senha"
      subtitle="Pelo menos 6 caracteres."
      onBack={() => router.back()}
    >
      <PasswordForm />
    </Screen>
  );
}

function PasswordForm() {
  const router = useRouter();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSave() {
    if (password.length < 6) {
      setError("A nova senha precisa de pelo menos 6 caracteres.");
      return;
    }
    if (password !== confirmation) {
      setError("As senhas não são iguais. Confira e tente de novo.");
      return;
    }
    if (!supabase) {
      toast("Supabase não configurado", { status: "error" });
      return;
    }
    setSaving(true);
    setError(null);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (updateError) {
      toast("Não foi possível trocar a senha", {
        description: traduzErroSenha(updateError.message),
        status: "error",
      });
      return;
    }
    setPassword("");
    setConfirmation("");
    toast("Senha atualizada", {
      description: "Use a nova senha no próximo acesso.",
      status: "success",
    });
    router.back();
  }

  const eyeButton = (
    <Pressable
      onPress={() => setShowPassword((v) => !v)}
      accessibilityRole="button"
      accessibilityLabel={showPassword ? "Ocultar senhas" : "Mostrar senhas"}
      hitSlop={8}
    >
      <MaterialSymbol
        name={showPassword ? "visibility_off" : "visibility"}
        color={colors.muted}
        size={20}
      />
    </Pressable>
  );

  return (
    <>
      <View className="gap-3 rounded-[28px] border border-border bg-surface p-5">
        <Input
          label="Nova senha"
          value={password}
          onChangeText={setPassword}
          placeholder="Nova senha"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          leftIcon={({ size, color }) => (
            <MaterialSymbol name="lock" size={size} color={color} />
          )}
          rightIcon={eyeButton}
        />
        <Input
          label="Confirmar nova senha"
          value={confirmation}
          onChangeText={setConfirmation}
          placeholder="Repita a nova senha"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          error={error ?? undefined}
          reserveErrorLine
          leftIcon={({ size, color }) => (
            <MaterialSymbol name="lock" size={size} color={color} />
          )}
          onSubmitEditing={() => void onSave()}
          returnKeyType="go"
        />
        <Text className="text-xs leading-4 text-muted">
          Você continua conectada neste aparelho.
        </Text>
      </View>
      <Button
        size="lg"
        onPress={() => void onSave()}
        className="w-full"
        disabled={saving || !password || !confirmation}
      >
        {saving ? "Trocando…" : "Trocar senha"}
      </Button>
    </>
  );
}

function traduzErroSenha(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("password should be at least") || m.includes("weak")) {
    return "Senha fraca demais para as regras do servidor. Use uma senha mais longa.";
  }
  if (m.includes("same as") || m.includes("different from")) {
    return "A nova senha precisa ser diferente da atual.";
  }
  if (
    m.includes("reauthentication") ||
    m.includes("session") ||
    m.includes("jwt") ||
    m.includes("token")
  ) {
    return "Sua sessão expirou. Saia, entre de novo e tente outra vez.";
  }
  if (m.includes("rate limit") || m.includes("too many")) {
    return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  }
  return "Não foi possível trocar a senha agora. Tente de novo em instantes.";
}
