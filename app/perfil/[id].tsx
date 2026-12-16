import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { GradientName } from "../../src/components/GradientName";
import { GroupedRow, GroupedSection } from "../../src/components/grouped";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { ProfileAvatar } from "../../src/components/ProfileAvatar";
import { toast } from "../../src/components/toast";
import { WhatsAppIcon } from "../../src/components/WhatsAppIcon";
import { useAuth } from "../../src/lib/auth";
import {
  fetchChatPersonProfile,
  type ChatPersonProfile,
} from "../../src/lib/chat";
import { isSupabaseConfigured } from "../../src/lib/config";
import { useAppTheme } from "../../src/lib/theme-provider";
import { roleLabel } from "../../src/lib/types";

/**
 * Perfil em tela própria (1.8.0), igual ao WhatsApp: sem a Screen
 * padrão de título centralizado — foto quase no topo, nome e cargo
 * embaixo e, abaixo, as informações (e-mail, papel e status).
 * Chega pelo cabeçalho da conversa, pela foto na lista, pelo menu
 * "Ver perfil" e pelos participantes do grupo. O toque em quem
 * enviou a mensagem no grupo continua abrindo o bottom sheet.
 *
 * Embaixo do nome vão os botões redondos de contato, ícone com o
 * nome da ação embaixo da bolha, igual ao WhatsApp: Mensagem (chat
 * direto no app) em todo perfil que não é o meu (1.11.0) e, só no
 * perfil do desenvolvedor (1.9.0), WhatsApp (link wa.me que o
 * Henrique passou).
 */
const DEVELOPER_WHATSAPP_URL = "https://wa.me/5598984575955";

/**
 * Último perfil exibido, fora do estado da tela (1.10.1): ao fechar,
 * a navegação pode remontar a tela sem o parâmetro antes do fim da
 * animação de saída — com o snapshot em módulo, o conteúdo continua
 * montado e visível até a tela sair de vez, igual ao WhatsApp.
 */
const profileCache = new Map<string, ChatPersonProfile>();
let lastShownProfile: ChatPersonProfile | null = null;

export default function Perfil() {
  const { loading, session, profile } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [person, setPerson] = useState<ChatPersonProfile | null>(() =>
    id ? (profileCache.get(id) ?? null) : lastShownProfile,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  // Na saída, o parâmetro pode sumir (e a tela remontar) antes do fim
  // da animação: vale o snapshot já exibido, nunca o esqueleto.
  const shownPerson =
    person ?? (id ? (profileCache.get(id) ?? null) : lastShownProfile);
  const loadingPerson = !shownPerson && loadedForId !== id;

  useEffect(() => {
    if (!session || !id) return;
    let mounted = true;
    fetchChatPersonProfile(id)
      .then((found) => {
        if (!mounted) return;
        if (found) {
          profileCache.set(found.id, found);
          lastShownProfile = found;
        }
        setPerson(found);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (mounted) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Não foi possível carregar o perfil.",
          );
        }
      })
      .finally(() => {
        if (mounted) setLoadedForId(id);
      });
    return () => {
      mounted = false;
    };
  }, [session, id]);

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (!session && !loading) return <Redirect href="/(auth)/login" />;

  const backButton = (
    <Pressable
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel="Voltar"
      className="h-11 w-11 items-center justify-center rounded-full"
      style={{ backgroundColor: colors.surface }}
    >
      <MaterialSymbol name="arrow_back" size={24} color={colors.foreground} />
    </Pressable>
  );

  if (loading || loadingPerson) {
    // Fundo do tema durante a transição — nunca a BootScreen branca.
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          paddingTop: insets.top + 8,
          paddingHorizontal: 20,
        }}
      >
        {backButton}
        <View className="mt-2 items-center">
          <View
            className="h-[140px] w-[140px] rounded-full"
            style={{ backgroundColor: colors.surfaceMuted }}
          />
          <View
            className="mt-4 h-7 w-44 rounded-full"
            style={{ backgroundColor: colors.surfaceMuted }}
          />
          <View
            className="mt-2 h-4 w-28 rounded-full"
            style={{ backgroundColor: colors.surfaceMuted }}
          />
        </View>
      </View>
    );
  }

  if (!shownPerson) {
    return (
      <View
        className="flex-1 px-5"
        style={{ backgroundColor: colors.background, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }}
      >
        {backButton}
        <View className="mt-10 gap-5">
          <EmptyState
            icon="person"
            title="Perfil não encontrado"
            description={
              loadError ??
              "Essa pessoa não está mais na equipe ou o perfil não existe."
            }
          />
          <Button size="lg" className="w-full" onPress={() => router.back()}>
            Voltar
          </Button>
        </View>
      </View>
    );
  }

  const isMe = shownPerson.id === profile?.id;
  const isDeveloper = shownPerson.role === "desenvolvedor";
  const statusLabel = shownPerson.status === "ativo" ? "Ativa" : "Inativa";

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 20,
      }}
    >
      {backButton}

      <View className="mt-2 items-center">
        <ProfileAvatar
          name={shownPerson.display_name}
          avatarPath={shownPerson.avatar_path}
          size={140}
        />
        {isDeveloper ? (
          <GradientName
            name={shownPerson.display_name}
            suffix={isMe ? " (você)" : undefined}
            className="mt-4 text-center text-2xl font-bold"
          />
        ) : (
          <Text className="mt-4 text-center text-2xl font-bold text-foreground">
            {shownPerson.display_name}
            {isMe ? " (você)" : ""}
          </Text>
        )}
        {/* <Text className="mt-1 text-center text-sm text-muted">
          {roleLabel(shownPerson.role)}
          {" · "}
          {statusLabel}
        </Text> */}
      </View>

      {!isMe ? (
        <View className="mt-6 flex-row items-start justify-center gap-10">
          <Pressable
            onPress={() =>
              router.push({ pathname: "/chat", params: { personId: shownPerson.id } })
            }
            accessibilityRole="button"
            accessibilityLabel="Mensagem"
            className="items-center gap-1.5"
          >
            <View
              className="h-14 w-14 items-center justify-center rounded-full"
              style={{ backgroundColor: colors.primarySoft }}
            >
              <MaterialSymbol name="send" size={26} color={colors.primary} />
            </View>
            <Text className="text-sm text-foreground">Mensagem</Text>
          </Pressable>

          {isDeveloper ? (
          <Pressable
            onPress={() =>
              void Linking.openURL(DEVELOPER_WHATSAPP_URL).catch(() =>
                toast("Não foi possível abrir o WhatsApp", {
                  status: "error",
                }),
              )
            }
            accessibilityRole="button"
            accessibilityLabel="WhatsApp"
            className="items-center gap-1.5"
          >
            <View
              className="h-14 w-14 items-center justify-center rounded-full"
              style={{ backgroundColor: colors.primarySoft }}
            >
              <WhatsAppIcon size={30} />
            </View>
            <Text className="text-sm text-foreground">WhatsApp</Text>
          </Pressable>
          ) : null}
        </View>
      ) : null}

      <View className="mt-8">
        <GroupedSection label="Informações">
          <GroupedRow icon="mail" label="E-mail" value={shownPerson.email} />
          <GroupedRow
            icon="person"
            label="Papel"
            value={roleLabel(shownPerson.role)}
          />
          <GroupedRow icon="check_circle" label="Status" value={statusLabel} />
        </GroupedSection>
      </View>
    </ScrollView>
    </View>
  );
}
