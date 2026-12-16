import * as ImagePicker from "expo-image-picker";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../src/components/button";
import { GradientName } from "../src/components/GradientName";
import { GroupedSection } from "../src/components/grouped";
import { Input } from "../src/components/input";
import { MaterialSymbol } from "../src/components/MaterialSymbol";
import { ProfileAvatar } from "../src/components/ProfileAvatar";
import { toast } from "../src/components/toast";
import { traduzErroDados } from "../src/lib/agenda-data";
import { AVATARS_BUCKET } from "../src/lib/avatar";
import { useAuth } from "../src/lib/auth";
import {
  fetchChatPeople,
  fetchGroupProfile,
  isChatMigrationMissing,
  updateGroupProfile,
  type ChatPerson,
  type GroupProfile,
} from "../src/lib/chat";
import { isSupabaseConfigured } from "../src/lib/config";
import { supabase } from "../src/lib/supabase";
import { useAppTheme } from "../src/lib/theme-provider";
import { isAdminRole, roleLabel } from "../src/lib/types";

/**
 * Perfil do grupo (1.11.0), igual ao WhatsApp e ao perfil dos
 * participantes: foto quase no topo, nome embaixo, descrição e a
 * lista de participantes. Só admin/desenvolvedor altera nome, foto
 * e descrição (a RPC confere no banco); participante só vê.
 * Tocar numa participante abre o perfil dela.
 */

type PendingPhoto =
  | { kind: "nova"; uri: string; base64: string; mimeType: string }
  | { kind: "remover" }
  | null;

export default function PerfilGrupo() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { loading, session, profile } = useAuth();
  const [group, setGroup] = useState<GroupProfile | null>(null);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto>(null);
  const [saving, setSaving] = useState(false);

  const canEdit = isAdminRole(profile?.role) && profile?.status === "ativo";

  useEffect(() => {
    if (!session) return;
    let mounted = true;
    void Promise.allSettled([fetchGroupProfile(), fetchChatPeople()]).then(
      ([groupResult, peopleResult]) => {
        if (!mounted) return;
        if (groupResult.status === "fulfilled") {
          setGroup(groupResult.value);
          setName(groupResult.value.name);
          setDescription(groupResult.value.description ?? "");
        }
        if (peopleResult.status === "fulfilled") {
          setPeople(peopleResult.value);
        }
      },
    );
    return () => {
      mounted = false;
    };
  }, [session]);

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (!session && !loading) return <Redirect href="/(auth)/login" />;

  const participants: ChatPerson[] = [
    ...(profile
      ? [
          {
            id: profile.id,
            display_name: profile.display_name,
            role: profile.role,
            status: profile.status,
            avatar_path: profile.avatar_path,
          },
        ]
      : []),
    ...people.filter((person) => person.id !== profile?.id),
  ].sort((a, b) => a.display_name.localeCompare(b.display_name, "pt-BR"));

  const changed =
    group !== null &&
    (name.trim() !== group.name ||
      description.trim() !== (group.description ?? "") ||
      pendingPhoto !== null);

  async function onPickPhoto() {
    const permission =
      await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast("Sem acesso às fotos", {
        description:
          "Libere o acesso à galeria nas configurações do aparelho para escolher a foto do grupo.",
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
    if (!group || saving) return;
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      toast("Use um nome de 2 a 80 caracteres", { status: "error" });
      return;
    }
    if (!supabase) return;
    const client = supabase;
    setSaving(true);
    let uploadedPath: string | null = null;
    try {
      if (pendingPhoto?.kind === "nova") {
        const ext =
          pendingPhoto.mimeType === "image/png"
            ? "png"
            : pendingPhoto.mimeType === "image/webp"
              ? "webp"
              : "jpg";
        uploadedPath = `grupo/${Date.now()}.${ext}`;
        const { error: uploadError } = await client.storage
          .from(AVATARS_BUCKET)
          .upload(uploadedPath, decodeBase64(pendingPhoto.base64), {
            contentType: pendingPhoto.mimeType,
            upsert: false,
          });
        if (uploadError) throw uploadError;
      }
      await updateGroupProfile({
        name: trimmed,
        description: description.trim() ? description.trim() : null,
        avatarPath:
          pendingPhoto === null
            ? null
            : pendingPhoto.kind === "remover"
              ? ""
              : uploadedPath,
      });
      if (pendingPhoto !== null && group.avatar_path) {
        await client.storage
          .from(AVATARS_BUCKET)
          .remove([group.avatar_path]);
      }
      setGroup({
        name: trimmed,
        description: description.trim() ? description.trim() : null,
        avatar_path:
          pendingPhoto === null
            ? group.avatar_path
            : pendingPhoto.kind === "remover"
              ? null
              : uploadedPath,
      });
      setPendingPhoto(null);
      toast("Grupo atualizado", { status: "success" });
    } catch (saveError) {
      if (uploadedPath) {
        await client.storage.from(AVATARS_BUCKET).remove([uploadedPath]);
      }
      toast("Não foi possível salvar o grupo", {
        description: isChatMigrationMissing(saveError)
          ? "O perfil do grupo ainda não foi ativado no banco. Rode a migration supabase/migrations/20261216133000_perfil_grupo.sql no SQL Editor do Supabase e tente de novo."
          : traduzErroDados(saveError),
        status: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 20,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          className="h-11 w-11 items-center justify-center rounded-full"
          style={{ backgroundColor: colors.surface }}
        >
          <MaterialSymbol
            name="arrow_back"
            size={24}
            color={colors.foreground}
          />
        </Pressable>

        <View className="mt-2 items-center">
          <Pressable
            disabled={!canEdit || saving}
            onPress={() => void onPickPhoto()}
            accessibilityRole={canEdit ? "button" : undefined}
            accessibilityLabel={canEdit ? "Alterar foto do grupo" : undefined}
          >
            {pendingPhoto?.kind === "nova" ? (
              <Image
                source={{ uri: pendingPhoto.uri }}
                accessibilityLabel="Nova foto do grupo escolhida"
                style={{ height: 140, width: 140, borderRadius: 70 }}
              />
            ) : group?.avatar_path && pendingPhoto?.kind !== "remover" ? (
              <ProfileAvatar
                name={group.name}
                avatarPath={group.avatar_path}
                size={140}
              />
            ) : (
              <View
                style={{
                  height: 140,
                  width: 140,
                  borderRadius: 70,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors.primarySoft,
                }}
              >
                <MaterialSymbol
                  name="groups_2"
                  size={76}
                  color={colors.primary}
                  filled
                />
              </View>
            )}
            {canEdit ? (
              <View
                style={{
                  position: "absolute",
                  right: 2,
                  bottom: 2,
                  height: 40,
                  width: 40,
                  borderRadius: 20,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors.primary,
                }}
              >
                <MaterialSymbol
                  name="photo_camera"
                  size={20}
                  color={colors.onPrimary}
                />
              </View>
            ) : null}
          </Pressable>

          <Text className="mt-4 text-center text-2xl font-bold text-foreground">
            {group?.name ?? "Equipe da clínica"}
          </Text>
          <Text className="mt-1 text-center text-sm text-muted">
            Grupo · {participants.length}{" "}
            {participants.length === 1 ? "participante" : "participantes"}
          </Text>
          {!canEdit && group?.description ? (
            <Text className="mt-3 px-2 text-center text-base leading-6 text-foreground">
              {group.description}
            </Text>
          ) : null}
        </View>

        {canEdit ? (
          <View className="mt-8 gap-4">
            <GroupedSection label="Editar grupo">
              <View className="gap-4 px-5 py-4">
                <Input
                  label="Nome do grupo"
                  value={name}
                  onChangeText={setName}
                  placeholder="Nome do grupo"
                  autoCapitalize="words"
                  maxLength={80}
                />
                <Input
                  label="Descrição"
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Descrição do grupo"
                  multiline
                  maxLength={512}
                />
                {group?.avatar_path || pendingPhoto?.kind === "nova" ? (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={saving}
                    onPress={() =>
                      setPendingPhoto(
                        group?.avatar_path ? { kind: "remover" } : null,
                      )
                    }
                  >
                    Remover foto
                  </Button>
                ) : null}
              </View>
            </GroupedSection>
            {changed ? (
              <Button
                size="lg"
                className="w-full"
                disabled={saving}
                onPress={() => void onSave()}
              >
                {saving ? "Salvando…" : "Salvar"}
              </Button>
            ) : null}
          </View>
        ) : null}

        <View className="mt-8">
          <GroupedSection
            label={`${participants.length} ${participants.length === 1 ? "participante" : "participantes"}`}
          >
            {participants.map((person) => (
              <Pressable
                key={person.id}
                accessibilityRole="button"
                accessibilityLabel={`Ver perfil de ${person.display_name}`}
                onPress={() => router.push(`/perfil/${person.id}`)}
                android_ripple={{ color: "transparent" }}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingHorizontal: 20,
                  paddingVertical: 10,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <ProfileAvatar
                  name={person.display_name}
                  avatarPath={person.avatar_path}
                  size={48}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  {person.role === "desenvolvedor" ? (
                    <GradientName
                      name={person.display_name}
                      suffix={
                        person.id === profile?.id ? " (você)" : undefined
                      }
                      className="text-base font-semibold"
                    />
                  ) : (
                    <Text
                      numberOfLines={1}
                      className="text-base font-semibold text-foreground"
                    >
                      {person.display_name}
                      {person.id === profile?.id ? " (você)" : ""}
                    </Text>
                  )}
                  <Text className="text-sm text-muted">
                    {roleLabel(person.role)}
                  </Text>
                </View>
                <MaterialSymbol
                  name="chevron_right"
                  size={20}
                  color={colors.muted}
                />
              </Pressable>
            ))}
          </GroupedSection>
        </View>
      </ScrollView>
    </View>
  );
}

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
