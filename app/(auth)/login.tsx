import { Link, Redirect } from "expo-router";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "../../src/components/button";
import { Input } from "../../src/components/input";
import { Logo } from "../../src/components/Logo";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { toast } from "../../src/components/toast";
import { useAppTheme } from "../../src/lib/theme-provider";
import { useKeyboardHeight } from "../../src/hooks/use-keyboard-height";
import { useAuth } from "../../src/lib/auth";
import { APP_NAME, APP_TAGLINE, isSupabaseConfigured } from "../../src/lib/config";
import { Divider } from "../../src/components/divider/Divider";

export default function Login() {
  const { session, signIn } = useAuth();
  const { colors } = useAppTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyboardHeight = useKeyboardHeight();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (session) return <Redirect href="/(tabs)" />;

  async function onSubmit() {
    if (!email.trim() || !password) {
      setError("Preencha e-mail e senha.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const problem = await signIn(email, password);
    setSubmitting(false);
    if (problem) {
      setError(problem);
      toast("Não foi possível entrar", { description: problem, status: "error" });
    }
    // Sucesso: o gate de sessão redireciona para as abas.
  }

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      style={{
        flex: 1,
        backgroundColor: colors.background,
        // Teclado por cima dos inputs no Android edge-to-edge
        // (1.15.5): a área rolável encolhe pela altura dele.
        paddingBottom: keyboardHeight,
      }}
    >
        <ScrollView
          contentContainerClassName="flex-grow px-6 pb-10 pt-[116px]"
          keyboardShouldPersistTaps="handled"
        >
          <View className="items-center">
            <Logo size={92} color={colors.foreground} />
            <Text
              className="mt-4 text-3xl font-bold text-foreground"
              style={{ marginTop: 16, fontSize: 30, fontWeight: "700", color: colors.foreground }}
            >
              {APP_NAME}
            </Text>
            <Text
              className="mt-1 text-sm text-muted"
              style={{ marginTop: 4, fontSize: 14, color: colors.muted }}
            >
              {APP_TAGLINE}
            </Text>
          </View>

          <View className="mt-10 gap-4 rounded-[28px] border-2 border-border border-dashed bg-surface p-5">
            <Input
              label="E-mail"
              value={email}
              onChangeText={setEmail}
              placeholder="voce@clinica.com.br"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              leftIcon={({ size, color }) => (
                <MaterialSymbol name="mail" size={size} color={color} />
              )}
            />
            <Input
              label="Senha"
              value={password}
              onChangeText={setPassword}
              placeholder="Sua senha"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="password"
              textContentType="password"
              error={error ?? undefined}
              reserveErrorLine
              leftIcon={({ size, color }) => (
                <MaterialSymbol name="lock" size={size} color={color} />
              )}
              rightIcon={
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  hitSlop={8}
                >
                  <MaterialSymbol
                    name={showPassword ? "visibility_off" : "visibility"}
                    size={20}
                    color={colors.muted}
                  />
                </Pressable>
              }
              onSubmitEditing={onSubmit}
              returnKeyType="go"
            />
            <Divider />
            <Button size="lg" className="mx-auto w-full" onPress={onSubmit} disabled={submitting}>
              {submitting ? "Entrando…" : "Entrar"}
            </Button>
            <Link href="/(auth)/recuperar-senha" asChild>
              <Pressable className="items-center" accessibilityRole="link">
                <Text className="text-sm font-medium text-muted border-b-2 border-muted border-dotted">
                  Esqueci minha senha
                </Text>
              </Pressable>
            </Link>
          </View>

          <Text className="mt-6 text-center text-xs leading-5 text-muted">
            Acesso só por convite da administração.
          </Text>
        </ScrollView>
    </SafeAreaView>
  );
}
