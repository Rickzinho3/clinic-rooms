import * as ImagePicker from "expo-image-picker";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../src/components/button";
import { GradientName } from "../src/components/GradientName";
import { GroupedSection } from "../src/components/grouped";
import { Input } from "../src/components/input";
import { MaterialSymbol } from "../src/components/MaterialSymbol";
import { Menu, MenuContent, MenuItem } from "../src/components/menu";
import {
  MorphingModal,
  MorphingModalHeader,
} from "../src/components/morphing-modal";
import { ProfileAvatar } from "../src/components/ProfileAvatar";
import { toast } from "../src/components/toast";
import { traduzErroDados } from "../src/lib/agenda-data";
import { AVATARS_BUCKET, signedAvatarUrl } from "../src/lib/avatar";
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
 * participantes: foto quase no topo, nome embaixo, descrição como
 * texto e a lista de participantes, sem campos na tela. Só
 * admin/desenvolvedor vê o menu ⋮ no canto superior direito, cuja
 * opção Editar abre o MorphingModal de nome e descrição (a RPC
 * confere no banco); a foto continua editável tocando nela.
 * Participante só vê. Tocar numa participante abre o perfil dela.
 */

export default function PerfilGrupo() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { loading, session, profile } = useAuth();
  const [group, setGroup] = useState<GroupProfile | null>(null);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [photoMenu, setPhotoMenu] = useState<"opcoes" | "excluir" | null>(
    null,
  );
  const [fullPhotoUrl, setFullPhotoUrl] = useState<string | null>(null);
  const menuAnchor = useRef<ViewInstance>(null);

  const canEdit = isAdminRole(profile?.role) && profile?.status === "ativo";

  useEffect(() => {
    if (!session) return;
    let mounted = true;
    void Promise.allSettled([fetchGroupProfile(), fetchChatPeople()]).then(
      ([groupResult, peopleResult]) => {
        if (!mounted) return;
        if (groupResult.status === "fulfilled") {
          setGroup(groupResult.value);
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
    if (!group || !supabase) return;
    const client = supabase;
    const mimeType = asset.mimeType ?? "image/jpeg";
    const ext =
      mimeType === "image/png"
        ? "png"
        : mimeType === "image/webp"
          ? "webp"
          : "jpg";
    const uploadedPath = `grupo/${Date.now()}.${ext}`;
    setSaving(true);
    try {
      const { error: uploadError } = await client.storage
        .from(AVATARS_BUCKET)
        .upload(uploadedPath, decodeBase64(asset.base64), {
          contentType: mimeType,
          upsert: false,
        });
      if (uploadError) throw uploadError;
      await updateGroupProfile({
        name: group.name,
        description: group.description,
        avatarPath: uploadedPath,
      });
      if (group.avatar_path) {
        await client.storage
          .from(AVATARS_BUCKET)
          .remove([group.avatar_path]);
      }
      setGroup({ ...group, avatar_path: uploadedPath });
      toast("Foto do grupo atualizada", { status: "success" });
    } catch (saveError) {
      await client.storage.from(AVATARS_BUCKET).remove([uploadedPath]);
      toast("Não foi possível salvar a foto do grupo", {
        description: isChatMigrationMissing(saveError)
          ? "O perfil do grupo ainda não foi ativado no banco. Rode a migration supabase/migrations/20261216133000_perfil_grupo.sql no SQL Editor do Supabase e tente de novo."
          : traduzErroDados(saveError),
        status: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  async function onViewFullPhoto() {
    if (!group?.avatar_path) return;
    const url = await signedAvatarUrl(group.avatar_path);
    if (!url) {
      toast("Não foi possível abrir a foto do grupo", { status: "error" });
      return;
    }
    setPhotoMenu(null);
    setFullPhotoUrl(url);
  }

  async function onDeletePhoto() {
    if (!group?.avatar_path || saving || !supabase) return;
    const client = supabase;
    const oldPath = group.avatar_path;
    setSaving(true);
    try {
      await updateGroupProfile({
        name: group.name,
        description: group.description,
        avatarPath: "",
      });
      await client.storage.from(AVATARS_BUCKET).remove([oldPath]);
      setGroup({ ...group, avatar_path: null });
      setPhotoMenu(null);
      toast("Foto do grupo excluída", { status: "success" });
    } catch (saveError) {
      toast("Não foi possível excluir a foto do grupo", {
        description: isChatMigrationMissing(saveError)
          ? "O perfil do grupo ainda não foi ativado no banco. Rode a migration supabase/migrations/20261216133000_perfil_grupo.sql no SQL Editor do Supabase e tente de novo."
          : traduzErroDados(saveError),
        status: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  function openEdit() {
    if (!group) return;
    setName(group.name);
    setDescription(group.description ?? "");
    setEditOpen(true);
  }

  async function onSaveEdit() {
    if (!group || saving) return;
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      toast("Use um nome de 2 a 80 caracteres", { status: "error" });
      return;
    }
    setSaving(true);
    try {
      await updateGroupProfile({
        name: trimmed,
        description: description.trim() ? description.trim() : null,
        avatarPath: null,
      });
      setGroup({
        ...group,
        name: trimmed,
        description: description.trim() ? description.trim() : null,
      });
      setEditOpen(false);
      toast("Grupo atualizado", { status: "success" });
    } catch (saveError) {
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
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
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
          {canEdit ? (
            <Menu
              open={menuOpen}
              onOpenChange={setMenuOpen}
              anchorRef={menuAnchor}
            >
              <View ref={menuAnchor} collapsable={false}>
                <Pressable
                  onPress={() => setMenuOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Opções do grupo"
                  className="h-11 w-11 items-center justify-center rounded-full"
                  style={{ backgroundColor: colors.surface }}
                >
                  <MaterialSymbol
                    name="more_vert"
                    size={24}
                    color={colors.foreground}
                  />
                </Pressable>
              </View>
              <MenuContent align="end" width={200}>
                <MenuItem
                  icon={
                    <MaterialSymbol
                      name="edit"
                      size={18}
                      color={colors.muted}
                    />
                  }
                  onSelect={openEdit}
                >
                  Editar
                </MenuItem>
              </MenuContent>
            </Menu>
          ) : (
            <View style={{ height: 44, width: 44 }} />
          )}
        </View>

        <View className="mt-2 items-center">
          <Pressable
            disabled={saving || (!canEdit && !group?.avatar_path)}
            onPress={() => setPhotoMenu("opcoes")}
            accessibilityRole={
              canEdit || group?.avatar_path ? "button" : undefined
            }
            accessibilityLabel={
              canEdit || group?.avatar_path ? "Foto do grupo" : undefined
            }
          >
            {group?.avatar_path ? (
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
          {group?.description ? (
            <Text className="mt-3 px-2 text-center text-base leading-6 text-foreground">
              {group.description}
            </Text>
          ) : null}
        </View>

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

      {photoMenu ? (
        <MorphingModal
          view={photoMenu}
          onClose={() => setPhotoMenu(null)}
          onBack={
            photoMenu === "excluir" ? () => setPhotoMenu("opcoes") : undefined
          }
          bottomInset={insets.bottom}
          dragHandleOnly
          accessibilityLabel="Foto do grupo"
        >
          {photoMenu === "opcoes" ? (
            <View>
              <MorphingModalHeader title="Foto do grupo" />
              <View className="mt-2">
                {group?.avatar_path ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ver foto completa"
                    android_ripple={{ color: "transparent" }}
                    onPress={() => void onViewFullPhoto()}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 14,
                      paddingHorizontal: 8,
                      paddingVertical: 14,
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <MaterialSymbol
                      name="open_in_full"
                      size={24}
                      color={colors.primary}
                    />
                    <Text className="text-base text-foreground">
                      Ver foto completa
                    </Text>
                  </Pressable>
                ) : null}
                {canEdit ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    group?.avatar_path ? "Trocar foto" : "Adicionar foto"
                  }
                  android_ripple={{ color: "transparent" }}
                  onPress={() => {
                    setPhotoMenu(null);
                    setTimeout(() => void onPickPhoto(), 350);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 14,
                    paddingHorizontal: 8,
                    paddingVertical: 14,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <MaterialSymbol
                    name="photo_library"
                    size={24}
                    color={colors.primary}
                  />
                  <Text className="text-base text-foreground">
                    {group?.avatar_path ? "Trocar foto" : "Adicionar foto"}
                  </Text>
                </Pressable>
                ) : null}
                {canEdit && group?.avatar_path ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Excluir foto"
                    android_ripple={{ color: "transparent" }}
                    onPress={() => setPhotoMenu("excluir")}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 14,
                      paddingHorizontal: 8,
                      paddingVertical: 14,
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <MaterialSymbol
                      name="delete"
                      size={24}
                      color={colors.destructive}
                    />
                    <Text
                      className="text-base"
                      style={{ color: colors.destructive }}
                    >
                      Excluir foto
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : (
            <View>
              <MorphingModalHeader
                title="Excluir foto?"
                onBack={() => setPhotoMenu("opcoes")}
              />
              <Text className="mt-3 px-1 text-base leading-6 text-muted">
                A foto atual do grupo será removida para toda a equipe.
              </Text>
              <View className="mt-5 gap-3">
                <Button
                  size="lg"
                  variant="destructive"
                  className="w-full"
                  disabled={saving}
                  onPress={() => void onDeletePhoto()}
                >
                  {saving ? "Excluindo…" : "Excluir"}
                </Button>
                <Button
                  size="lg"
                  variant="secondary"
                  className="w-full"
                  disabled={saving}
                  onPress={() => setPhotoMenu("opcoes")}
                >
                  Cancelar
                </Button>
              </View>
            </View>
          )}
        </MorphingModal>
      ) : null}

      <Modal
        visible={fullPhotoUrl !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setFullPhotoUrl(null)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fechar foto completa"
          onPress={() => setFullPhotoUrl(null)}
          style={{
            flex: 1,
            backgroundColor: "#000000",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {fullPhotoUrl ? (
            <Image
              source={{ uri: fullPhotoUrl }}
              accessibilityLabel="Foto completa do grupo"
              resizeMode="contain"
              style={{ width: "100%", height: "100%" }}
            />
          ) : null}
        </Pressable>
      </Modal>

      {editOpen ? (
        <MorphingModal
          view="editar"
          onClose={() => setEditOpen(false)}
          bottomInset={insets.bottom}
          dragHandleOnly
          accessibilityLabel="Editar grupo"
        >
          <View>
            <MorphingModalHeader title="Editar grupo" />
            <View className="mt-4 gap-4">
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
              <Button
                size="lg"
                className="w-full"
                disabled={saving}
                onPress={() => void onSaveEdit()}
              >
                {saving ? "Salvando…" : "Salvar"}
              </Button>
            </View>
          </View>
        </MorphingModal>
      ) : null}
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
