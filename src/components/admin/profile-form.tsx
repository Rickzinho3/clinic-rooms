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
import {
  roleLabel,
  type Profile,
  type ProfileStatus,
  type UserRole,
} from "../../lib/types";
import { Button } from "../button";
import { UserCard } from "../grouped";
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
 * Editar profissional (fase 6): nome de exibição, papel e status do perfil
 * já existente. Conta nova nasce em Nova profissional, via Edge Function
 * que valida a admin no servidor; o perfil nasce pelo trigger.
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
  const isDeveloper = profile.role === "desenvolvedor";
  // Cargo/status do desenvolvedor: só ele mesmo muda. Para os outros,
  // os seletores ficam desativados (e o banco barra também, via trigger).
  const roleStatusLocked = isDeveloper && !isSelf;
  const canGrantDeveloper = currentUser.role === "desenvolvedor";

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
        description: `${trimmed} · ${roleLabel(role)} · ${status === "ativo" ? "Ativa" : "Inativa"}.`,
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
      <UserCard
        name={profile.display_name}
        nameSuffix={isSelf ? " (você)" : undefined}
        email={profile.email}
        avatarPath={profile.avatar_path}
        gradientName={isDeveloper}
        role={`${roleLabel(profile.role)} · ${profile.status === "ativo" ? "Ativa" : "Inativa"}`}
      />
      {/* <Text className="px-1 text-center text-xs leading-4 text-muted">
        O e-mail é a identidade da conta e não muda por aqui. Senha esquecida
        se resolve no &ldquo;Esqueci minha senha&rdquo; do login.
      </Text> */}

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
          disabled={roleStatusLocked}
          onValueChange={(value) => setRole(value as UserRole)}
        >
          <SelectTrigger accessibilityLabel="Papel" className="rounded-2xl">
            <SelectValue placeholder="Escolha o papel" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="profissional">Profissional</SelectItem>
            <SelectItem value="admin">Administração</SelectItem>
            {canGrantDeveloper || isDeveloper ? (
              <SelectItem value="desenvolvedor">Desenvolvedor</SelectItem>
            ) : null}
          </SelectContent>
        </Select>

        <Text className="mb-1.5 mt-4 text-xs font-medium text-muted">Status</Text>
        <Select
          value={status}
          disabled={roleStatusLocked}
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
          Inativa perde o acesso; o histórico fica.
        </Text>

        {roleStatusLocked ? (
          <View className="mt-4">
            <InfoCard icon="lock">
              Papel e status do desenvolvedor só ele mesmo altera. Aqui, só
              o nome muda.
            </InfoCard>
          </View>
        ) : isSelf && !isDeveloper ? (
          <View className="mt-4">
            <InfoCard icon="lock">
              Você não tira o próprio papel nem se desativa — proteção para
              não se trancar para fora. Aqui, só o nome muda.
            </InfoCard>
          </View>
        ) : isSelf && isDeveloper ? (
          <View className="mt-4">
            <InfoCard icon="lock">
              Só você altera o próprio papel e status. Se se desativar ou
              sair do cargo, perde o acesso de administração na hora.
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
