import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { invalidateAgendaCache } from "../../hooks/use-agenda-data";
import {
  traduzErroAdmin,
  updateProfile,
  validateProfileChange,
  type AdminProfile,
} from "../../lib/admin";
import { useAuth } from "../../lib/auth";
import type { Profile, ProfileStatus, UserRole } from "../../lib/types";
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
import { ActivePill, FormError, FormSection, InfoCard, useFocusedRef } from "./admin-ui";

/**
 * Editar profissional (fase 6): nome de exibição, papel e status do perfil
 * já existente. Conta nova não nasce aqui — com o cadastro público
 * desligado, criar acesso exige a chave secreta, que nunca entra no app;
 * a conta é criada no painel do Supabase e o perfil nasce pelo trigger.
 * Proteções: ninguém se rebaixa/desativa e nunca falta admin ativa.
 */
export function ProfileForm({
  profile,
  profiles,
  currentUser,
}: {
  profile: AdminProfile;
  profiles: AdminProfile[];
  currentUser: Profile;
}) {
  const router = useRouter();
  const focusedRef = useFocusedRef();
  const { refreshProfile } = useAuth();
  const isSelf = profile.id === currentUser.id;

  const [displayName, setDisplayName] = useState(profile.display_name);
  const [role, setRole] = useState<UserRole>(profile.role);
  const [status, setStatus] = useState<ProfileStatus>(profile.status);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const protection = validateProfileChange(
    profiles,
    profile.id,
    { role, status },
    currentUser.id,
  );

  async function onSave() {
    if (saving) return;
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setNameError("Use pelo menos 2 caracteres.");
      return;
    }
    if (trimmed.length > 80) {
      setNameError("Use no máximo 80 caracteres.");
      return;
    }
    setNameError(null);
    if (protection) {
      setFormError(protection);
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      await updateProfile(profile.id, { displayName: trimmed, role, status });
      invalidateAgendaCache();
      if (isSelf) await refreshProfile();
      toast("Profissional atualizada", {
        status: "success",
        description: `${trimmed} · ${role === "admin" ? "Administração" : "Profissional"} · ${status === "ativo" ? "Ativa" : "Inativa"}.`,
      });
      if (focusedRef.current) router.back();
    } catch (err) {
      const message = traduzErroAdmin(err, "profissional");
      setFormError(message);
      toast("Não foi possível salvar", {
        status: "error",
        description: message,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      title="Profissional"
      subtitle={isSelf ? "Seu perfil na clínica." : "Nome, papel e status do acesso."}
      onBack={saving ? undefined : () => router.back()}
    >
      <View className="items-center rounded-3xl bg-surface px-6 py-8">
        <View className="h-16 w-16 items-center justify-center rounded-full bg-primary-soft">
          <MaterialSymbol name="person" size={34} filled />
        </View>
        <Text className="mt-3 text-lg font-semibold text-foreground">
          {profile.display_name}
          {isSelf ? " (você)" : ""}
        </Text>
        <Text className="mt-0.5 text-sm text-muted">{profile.email}</Text>
        <View className="mt-3 flex-row items-center gap-2">
          <View className="rounded-full bg-surface-muted px-3 py-1">
            <Text className="text-xs font-medium text-muted">
              {profile.role === "admin" ? "Administração" : "Profissional"}
            </Text>
          </View>
          <ActivePill active={profile.status === "ativo"} />
        </View>
        <Text className="mt-3 text-center text-xs leading-4 text-muted">
          O e-mail é a identidade da conta e não muda por aqui. Senha esquecida
          se resolve pelo &ldquo;Esqueci minha senha&rdquo; na tela de login.
        </Text>
      </View>

      <FormSection title="Dados do perfil">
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

        <Text className="mb-1.5 mt-4 text-xs font-medium text-muted">Status</Text>
        <Select
          value={status}
          onValueChange={(value) => setStatus(value as ProfileStatus)}
        >
          <SelectTrigger accessibilityLabel="Status" className="rounded-2xl">
            <SelectValue placeholder="Escolha o status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ativo">Ativa</SelectItem>
            <SelectItem value="inativo">Inativa</SelectItem>
          </SelectContent>
        </Select>

        <Text className="mt-2 text-xs leading-4 text-muted">
          Profissional vê a agenda e mexe nas próprias reservas. Administração
          também gerencia salas, modalidades, profissionais e bloqueios.
          Inativa perde o acesso; o histórico fica.
        </Text>

        {isSelf ? (
          <View className="mt-4">
            <InfoCard icon="lock">
              Você não pode tirar o próprio papel de administração nem
              desativar a própria conta — é a proteção para não se trancar
              para fora. Aqui você só troca o nome de exibição.
            </InfoCard>
          </View>
        ) : null}

        {status === "inativo" && profile.futureBookings > 0 ? (
          <View className="mt-4">
            <InfoCard icon="warning">
              {profile.display_name} tem {profile.futureBookings}{" "}
              {profile.futureBookings === 1
                ? "reserva confirmada futura"
                : "reservas confirmadas futuras"}
              . Inativar não cancela nenhuma — cancele ou troque na Agenda, se
              for o caso.
            </InfoCard>
          </View>
        ) : null}
      </FormSection>

      <FormError message={formError ?? protection} />

      <Button
        size="lg"
        className="w-full"
        disabled={saving || Boolean(protection)}
        onPress={() => void onSave()}
      >
        {saving ? "Salvando…" : "Salvar alterações"}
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
