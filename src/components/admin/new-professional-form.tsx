import { useRouter } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";

import { invalidateAgendaCache } from "../../hooks/use-agenda-data";
import { createProfessional, traduzErroAdmin } from "../../lib/admin";
import type { UserRole } from "../../lib/types";
import { Button } from "../button";
import { Input } from "../input";
import { MaterialSymbol } from "../MaterialSymbol";
import { Screen } from "../Screen";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../select";
import { toast } from "../toast";
import { FormError, FormSection, InfoCard, useFocusedRef } from "./admin-ui";

/**
 * Nova profissional (0.18.0): cadastro pelo app, só para admin ativa.
 * Quem cria a conta é a Edge Function `criar-profissional`, que valida o
 * JWT da admin no servidor antes de usar a chave secreta — ela nunca entra
 * no celular. A senha inicial é combinada com a profissional, que troca em
 * Configurações no primeiro acesso.
 */
export function NewProfessionalForm() {
  const router = useRouter();
  const focusedRef = useFocusedRef();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("profissional");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  async function onSave() {
    if (saving) return;
    const name = displayName.trim();
    const mail = email.trim().toLowerCase();
    let valid = true;
    if (name.length < 2 || name.length > 80) {
      setNameError("Use entre 2 e 80 caracteres.");
      valid = false;
    } else setNameError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setEmailError("Confira o e-mail — é com ele que ela entra no app.");
      valid = false;
    } else setEmailError(null);
    if (password.length < 8) {
      setPasswordError("Use pelo menos 8 caracteres na senha inicial.");
      valid = false;
    } else setPasswordError(null);
    if (!valid) return;

    setFormError(null);
    setSaving(true);
    try {
      const profile = await createProfessional({
        displayName: name,
        email: mail,
        role,
        password,
      });
      invalidateAgendaCache();
      toast("Profissional cadastrada", {
        status: "success",
        description: `${profile.display_name} já pode entrar com ${profile.email} e a senha inicial.`,
      });
      if (focusedRef.current) router.back();
    } catch (err) {
      const message = traduzErroAdmin(err, "profissional");
      setFormError(message);
      toast("Não foi possível cadastrar", {
        status: "error",
        description: message,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      title="Nova profissional"
      subtitle="Cria o acesso e o perfil de uma vez."
      onBack={saving ? undefined : () => router.back()}
    >
      <FormSection title="Dados do acesso">
        <Input
          label="Nome de exibição"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Nome que aparece na agenda"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          error={nameError ?? undefined}
          reserveErrorLine
          leftIcon={({ size, color }) => (
            <MaterialSymbol name="person" size={size} color={color} />
          )}
        />
        <Input
          label="E-mail"
          value={email}
          onChangeText={setEmail}
          placeholder="profissional@clinica.com.br"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          error={emailError ?? undefined}
          reserveErrorLine
          leftIcon={({ size, color }) => (
            <MaterialSymbol name="mail" size={size} color={color} />
          )}
        />

        <Text className="mb-1.5 mt-4 text-xs font-medium text-muted">Papel</Text>
        <Select
          value={role}
          onValueChange={(value) => setRole(value as UserRole)}
        >
          <SelectTrigger accessibilityLabel="Papel" className="rounded-2xl">
            <SelectValue placeholder="Escolha o papel" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="profissional">Profissional</SelectItem>
            <SelectItem value="admin">Administração</SelectItem>
          </SelectContent>
        </Select>

        <Input
          label="Senha inicial"
          value={password}
          onChangeText={setPassword}
          placeholder="Combinada com a profissional"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          error={passwordError ?? undefined}
          reserveErrorLine
          leftIcon={({ size, color }) => (
            <MaterialSymbol name="lock" size={size} color={color} />
          )}
        />
        <Text className="mt-2 text-xs leading-4 text-muted">
          Ela entra com o e-mail e esta senha, e troca em Configurações no
          primeiro acesso. A conta já nasce ativa e aparece na agenda e no
          chat.
        </Text>
      </FormSection>

      <InfoCard icon="lock">
        O cadastro passa pelo servidor do Supabase, que confere seu papel de
        administração antes de criar a conta. Nenhuma chave secreta fica no
        celular.
      </InfoCard>

      <FormError message={formError} />

      <Button
        size="lg"
        className="w-full"
        disabled={saving}
        onPress={() => void onSave()}
      >
        {saving ? "Cadastrando…" : "Cadastrar profissional"}
      </Button>
      <Button
        variant="ghost"
        size="lg"
        className="w-full"
        disabled={saving}
        onPress={() => router.back()}
      >
        Cancelar e voltar
      </Button>
    </Screen>
  );
}
