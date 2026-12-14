import * as ImagePicker from "expo-image-picker";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { Image, Text, View } from "react-native";

import { BootScreen } from "../../src/components/BootScreen";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { GroupedRow, GroupedSection } from "../../src/components/grouped";
import { Input } from "../../src/components/input";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { ProfileAvatar } from "../../src/components/ProfileAvatar";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import { traduzErroDados } from "../../src/lib/agenda-data";
import { AVATARS_BUCKET } from "../../src/lib/avatar";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import { supabase } from "../../src/lib/supabase";
import type { Profile } from "../../src/lib/types";

/**
 * Configurações → Editar perfil (0.12.0): foto de perfil (adicionar,
 * trocar, remover), nome de exibição e os dados reais da conta em
 * somente leitura (e-mail, papel, status — papel/status são da
 * administração, e-mail é a identidade da conta). Substitui o antigo
 * módulo "Nome de exibição".
 */
export default function EditarPerfil() {
  const router = useRouter();
  const { loading, session, profile, profileError, refreshProfile } = useAuth();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    <Screen
      title="Editar perfil"
      subtitle="Sua foto e seu nome na agenda e no chat."
      onBack={() => router.back()}
    >
      {profile ? (
        <ProfileForm
          key={`${profile.id}-${profile.display_name}-${profile.avatar_path ?? ""}`}
          profile={profile}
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

type PendingPhoto =
  | { kind: "nova"; uri: string; base64: string; mimeType: string }
  | { kind: "remover" }
  | null;

function ProfileForm({
  profile,
  onSaved,
}: {
  profile: Profile;
  onSaved: () => Promise<void>;
}) {
  const router = useRouter();
  const [name, setName] = useState(profile.display_name);
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changed =
    name.trim() !== profile.display_name.trim() || pendingPhoto !== null;
  const papel = profile.role === "admin" ? "Administração" : "Profissional";

  async function onPickPhoto() {
    const permission =
      await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast("Sem acesso às fotos", {
        description:
          "Libere o acesso à galeria nas configurações do aparelho para escolher uma foto de perfil.",
        status: "error",
      });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
      base64: true,
    });
    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0];
    if (!asset.base64) {
      toast("Não foi possível ler a foto", { status: "error" });
      return;
    }
    setPendingPhoto({
      kind: "nova",
      uri: asset.uri,
      base64: asset.base64,
      mimeType: asset.mimeType ?? "image/jpeg",
    });
  }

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
    const client = supabase;
    setSaving(true);
    setError(null);

    let uploadedPath: string | null = null;
    try {
      // 1) Foto nova sobe primeiro; se o resto falhar, ela é apagada.
      if (pendingPhoto?.kind === "nova") {
        const ext =
          pendingPhoto.mimeType === "image/png"
            ? "png"
            : pendingPhoto.mimeType === "image/webp"
              ? "webp"
              : "jpg";
        uploadedPath = `${profile.id}/${Date.now()}.${ext}`;
        const { error: uploadError } = await client.storage
          .from(AVATARS_BUCKET)
          .upload(uploadedPath, decodeBase64(pendingPhoto.base64), {
            contentType: pendingPhoto.mimeType,
            upsert: false,
          });
        if (uploadError) throw uploadError;
      }

      // 2) Nome + foto numa RPC só (null = manter, '' = remover).
      const { error: rpcError } = await client.rpc("update_my_profile", {
        p_display_name: trimmed,
        p_avatar_path:
          pendingPhoto === null
            ? null
            : pendingPhoto.kind === "remover"
              ? ""
              : uploadedPath,
      });
      if (rpcError) {
        // Migration da foto ainda não rodada: o nome ainda salva pela
        // RPC antiga; foto, só depois da migration.
        if (pendingPhoto === null && isMigrationMissing(rpcError)) {
          const { error: legacyError } = await client.rpc(
            "update_my_display_name",
            { p_display_name: trimmed },
          );
          if (legacyError) throw legacyError;
        } else {
          throw rpcError;
        }
      }

      // 3) Foto antiga sai do Storage (melhor esforço, sem travar).
      if (pendingPhoto !== null && profile.avatar_path) {
        await client.storage
          .from(AVATARS_BUCKET)
          .remove([profile.avatar_path]);
      }

      await onSaved();
      toast("Perfil atualizado", { status: "success" });
      router.back();
    } catch (saveError) {
      if (uploadedPath) {
        await client.storage.from(AVATARS_BUCKET).remove([uploadedPath]);
      }
      toast("Não foi possível salvar o perfil", {
        description: isMigrationMissing(saveError)
          ? "A foto de perfil ainda não foi ativada no banco. Rode a migration supabase/migrations/20261214110000_perfil_foto.sql no SQL Editor do Supabase e tente de novo."
          : traduzErroDados(saveError),
        status: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <View className="items-center gap-4 rounded-[28px] border border-border bg-surface px-5 py-6">
        {pendingPhoto?.kind === "nova" ? (
          <Image
            source={{ uri: pendingPhoto.uri }}
            accessibilityLabel="Nova foto de perfil escolhida"
            className="h-24 w-24 rounded-full"
          />
        ) : (
          <ProfileAvatar
            name={profile.display_name}
            avatarPath={
              pendingPhoto?.kind === "remover" ? null : profile.avatar_path
            }
            size={96}
          />
        )}
        <View className="flex-row gap-2">
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void onPickPhoto()}
            disabled={saving}
          >
            {profile.avatar_path || pendingPhoto?.kind === "nova"
              ? "Trocar foto"
              : "Adicionar foto"}
          </Button>
          {profile.avatar_path || pendingPhoto?.kind === "nova" ? (
            <Button
              size="sm"
              variant="destructive"
              onPress={() =>
                setPendingPhoto(
                  profile.avatar_path ? { kind: "remover" } : null,
                )
              }
              disabled={saving}
            >
              Remover
            </Button>
          ) : null}
        </View>
        <Text className="text-center text-xs leading-4 text-muted">
          A foto aparece para a equipe na agenda e no chat.
        </Text>
      </View>

      <View className="rounded-[28px] border border-border bg-surface p-5">
        <Input
          label="Nome de exibição"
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
          É assim que você aparece na agenda compartilhada.
        </Text>
      </View>

      <GroupedSection label="Conta">
        <GroupedRow icon="mail" label="E-mail" value={profile.email} />
        <GroupedRow icon="badge" label="Papel" value={papel} />
        <GroupedRow
          icon="check_circle"
          label="Status"
          value={profile.status === "ativo" ? "Ativa" : "Inativa"}
        />
      </GroupedSection>
      <Text className="px-1 text-center text-xs leading-4 text-muted">
        E-mail, papel e status não mudam por aqui — papel e status são
        definidos pela administração.
      </Text>

      <Button
        size="lg"
        className="w-full"
        onPress={() => void onSave()}
        disabled={saving || !changed}
      >
        {saving ? "Salvando…" : "Salvar perfil"}
      </Button>
    </>
  );
}

function isMigrationMissing(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : "";
  const m = message.toLowerCase();
  return (
    m.includes("update_my_profile") ||
    m.includes("avatar_path") ||
    m.includes("bucket not found") ||
    m.includes("schema cache")
  );
}

/** Base64 -> bytes, sem depender de pacote novo. */
function decodeBase64(base64: string): Uint8Array {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = alphabet.indexOf(clean[i]);
    const b = alphabet.indexOf(clean[i + 1] ?? "A");
    const c = clean[i + 2] === "=" ? -1 : alphabet.indexOf(clean[i + 2] ?? "A");
    const d = clean[i + 3] === "=" ? -1 : alphabet.indexOf(clean[i + 3] ?? "A");
    bytes.push((a << 2) | (b >> 4));
    if (c >= 0) bytes.push(((b & 15) << 4) | (c >> 2));
    if (d >= 0) bytes.push(((c & 3) << 6) | d);
  }
  return new Uint8Array(bytes);
}
