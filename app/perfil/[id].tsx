import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { BootScreen } from "../../src/components/BootScreen";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { GradientName } from "../../src/components/GradientName";
import { GroupedRow, GroupedSection } from "../../src/components/grouped";
import { ProfileAvatar } from "../../src/components/ProfileAvatar";
import { Screen } from "../../src/components/Screen";
import { useAuth } from "../../src/lib/auth";
import {
  fetchChatPersonProfile,
  type ChatPersonProfile,
} from "../../src/lib/chat";
import { isSupabaseConfigured } from "../../src/lib/config";
import { roleLabel } from "../../src/lib/types";

/**
 * Perfil em tela própria (1.8.0), igual ao WhatsApp: foto grande,
 * nome e, abaixo, as informações — e-mail, papel e status. Chega
 * pelo cabeçalho da conversa, pela foto na lista, pelo menu
 * "Ver perfil" e pelos participantes do grupo. O toque em quem
 * enviou a mensagem no grupo continua abrindo o bottom sheet.
 */
export default function Perfil() {
  const { loading, session, profile } = useAuth();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [person, setPerson] = useState<ChatPersonProfile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  const loadingPerson = loadedForId !== id;

  useEffect(() => {
    if (!session || !id) return;
    let mounted = true;
    fetchChatPersonProfile(id)
      .then((found) => {
        if (!mounted) return;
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
  if (loading || (session && loadingPerson)) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  if (loadError || !person) {
    return (
      <Screen title="Perfil" onBack={() => router.back()}>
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
      </Screen>
    );
  }

  const isMe = person.id === profile?.id;
  const statusLabel = person.status === "ativo" ? "Ativa" : "Inativa";

  return (
    <Screen title="Perfil" onBack={() => router.back()}>
      <View className="items-center gap-2">
        <ProfileAvatar
          name={person.display_name}
          avatarPath={person.avatar_path}
          size={128}
        />
        {person.role === "desenvolvedor" ? (
          <GradientName
            name={person.display_name}
            suffix={isMe ? " (você)" : undefined}
            className="mt-2 text-center text-2xl font-bold"
          />
        ) : (
          <Text className="mt-2 text-center text-2xl font-bold text-foreground">
            {person.display_name}
            {isMe ? " (você)" : ""}
          </Text>
        )}
        <Text className="text-center text-sm text-muted">
          {roleLabel(person.role)}
          {" · "}
          {statusLabel}
        </Text>
      </View>

      <GroupedSection label="Informações">
        <GroupedRow icon="mail" label="E-mail" value={person.email} />
        <GroupedRow
          icon="person"
          label="Papel"
          value={roleLabel(person.role)}
        />
        <GroupedRow icon="check_circle" label="Status" value={statusLabel} />
      </GroupedSection>
    </Screen>
  );
}
