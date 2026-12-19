import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "../../src/components/button";
import { Input } from "../../src/components/input";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { toast } from "../../src/components/toast";
import { useKeyboardHeight } from "../../src/hooks/use-keyboard-height";
import { useAuth } from "../../src/lib/auth";
import { useAppTheme } from "../../src/lib/theme-provider";
import { Divider } from "../../src/components/divider/Divider";

export default function RecuperarSenha() {
  const { requestPasswordReset } = useAuth();
  const { colors } = useAppTheme();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const keyboardHeight = useKeyboardHeight();

  async function onSubmit() {
    if (!email.trim()) return;
    setSubmitting(true);
    const problem = await requestPasswordReset(email);
    setSubmitting(false);
    if (problem) {
      toast("Não foi possível enviar", { description: problem, status: "error" });
      return;
    }
    setSent(true);
  }

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      style={{ paddingBottom: keyboardHeight }}
    >
      <ScrollView contentContainerClassName="flex-grow px-6 pb-10 pt-[116px]">
        <Text
          className="text-center text-[48px] font-bold text-foreground"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          Recuperar senha
        </Text>
        <Text className="mx-auto mt-1 max-w-[320px] text-center text-sm leading-5 text-muted">
          Enviamos um link para o e-mail da sua conta.
        </Text>

        {sent ? (
          <View className="mt-8 items-center rounded-[28px] border border-border bg-surface px-6 py-8">
            <MaterialSymbol name="mail" size={36} color={colors.primary} />
            <Text className="mt-3 text-center text-base font-semibold text-foreground">
              Verifique seu e-mail
            </Text>
            <Text className="mt-1 text-center text-sm text-muted">
              Se houver uma conta com esse e-mail, o link de recuperação já
              está a caminho.
            </Text>
          </View>
        ) : (
          <View className="mt-8 gap-4 rounded-[28px] border border-border bg-surface p-5">
            <Input
              label="E-mail"
              value={email}
              onChangeText={setEmail}
              placeholder="voce@clinica.com.br"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              leftIcon={({ size, color }) => (
                <MaterialSymbol name="mail" size={size} color={color} />
              )}
            />
            <Divider />
            <Button size="lg" className="w-full" onPress={onSubmit} disabled={submitting}>
              {submitting ? "Enviando…" : "Enviar link"}
            </Button>
          </View>
        )}

        <Link href="/(auth)/login" asChild>
          <Pressable className="mt-6 items-center py-2 flex-row gap-2 mx-auto" accessibilityRole="link">
            <MaterialSymbol name="chevron_left" color={colors.primary}/>
            <Text className="text-sm font-medium text-primary">
              Voltar para o login
            </Text>
          </Pressable>
        </Link>
      </ScrollView>
    </SafeAreaView>
  );
}
