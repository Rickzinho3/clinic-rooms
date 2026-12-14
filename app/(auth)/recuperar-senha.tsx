import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "../../src/components/button";
import { Input } from "../../src/components/input";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { toast } from "../../src/components/toast";
import { useAuth } from "../../src/lib/auth";

export default function RecuperarSenha() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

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
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerClassName="flex-grow justify-center px-6 py-10">
        <Text className="text-2xl font-bold text-foreground">
          Recuperar senha
        </Text>
        <Text className="mt-2 text-sm leading-5 text-muted">
          Informe o e-mail da sua conta e enviaremos um link para criar uma
          nova senha.
        </Text>

        {sent ? (
          <View className="mt-8 items-center rounded-3xl bg-surface px-6 py-8">
            <MaterialSymbol name="mail" size={36} />
            <Text className="mt-3 text-center text-base font-semibold text-foreground">
              Verifique seu e-mail
            </Text>
            <Text className="mt-1 text-center text-sm text-muted">
              Se houver uma conta com esse e-mail, o link de recuperação já
              está a caminho.
            </Text>
          </View>
        ) : (
          <View className="mt-8 gap-4">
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
            <Button size="lg" onPress={onSubmit} disabled={submitting}>
              {submitting ? "Enviando…" : "Enviar link"}
            </Button>
          </View>
        )}

        <Link href="/(auth)/login" asChild>
          <Pressable className="mt-6 items-center py-2" accessibilityRole="link">
            <Text className="text-sm font-medium text-primary">
              Voltar para o login
            </Text>
          </Pressable>
        </Link>
      </ScrollView>
    </SafeAreaView>
  );
}
