import { Redirect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BootScreen } from "../src/components/BootScreen";
import { Button } from "../src/components/button";
import { EmptyState } from "../src/components/EmptyState";
import { MaterialSymbol } from "../src/components/MaterialSymbol";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "../src/components/message";
import { MessageBubble } from "../src/components/message-bubble";
import { ProfileAvatar } from "../src/components/ProfileAvatar";
import { PromptInput } from "../src/components/prompt-input";
import { toast } from "../src/components/toast";
import { useAuth } from "../src/lib/auth";
import {
  ensureDirectChat,
  ensureTeamChat,
  fetchChatMessages,
  fetchChatPeople,
  markChatRead,
  sendChatMessage,
  subscribeChatMessages,
  traduzErroChat,
  type ChatMessageDetailed,
  type ChatPerson,
} from "../src/lib/chat";
import { isSupabaseConfigured } from "../src/lib/config";
import { formatTime } from "../src/lib/dates";
import { palette } from "../src/lib/theme";

/**
 * Chat da equipe (0.11.0): conversa da equipe + conversas diretas com
 * cada profissional, em tempo real (Supabase Realtime), com os
 * componentes beUI Native message / message-bubble / prompt-input.
 * Preparado para o futuro pedido de troca pelo chat (o prompt-input
 * ganha a ação e a mensagem kind 'troca' carrega o pedido) — ainda
 * não implementado, então nenhuma ação falsa aparece aqui.
 */
type Target = { kind: "equipe" } | { kind: "direta"; person: ChatPerson };

export default function Chat() {
  const router = useRouter();
  const { loading, session, profile } = useAuth();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];

  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [target, setTarget] = useState<Target>({ kind: "equipe" });
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageDetailed[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingChat, setLoadingChat] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const peopleById = useRef(new Map<string, ChatPerson>());

  const myId = profile?.id ?? session?.user.id;

  const openConversation = useCallback(
    async (next: Target) => {
      setLoadingChat(true);
      setError(null);
      try {
        const id =
          next.kind === "equipe"
            ? await ensureTeamChat()
            : await ensureDirectChat(next.person.id);
        const loaded = await fetchChatMessages(id);
        setConversationId(id);
        setMessages(loaded);
        if (myId) void markChatRead(id, myId);
      } catch (e) {
        setConversationId(null);
        setMessages([]);
        setError(traduzErroChat(e));
      } finally {
        setLoadingChat(false);
      }
    },
    [myId],
  );

  useEffect(() => {
    if (!session) return;
    let active = true;
    void (async () => {
      try {
        const loaded = await fetchChatPeople();
        if (!active) return;
        peopleById.current = new Map(loaded.map((p) => [p.id, p]));
        setPeople(loaded.filter((p) => p.id !== myId));
      } catch {
        // A lista de pessoas é secundária; a conversa da equipe ainda abre
        // (e é ela que mostra o erro da migration, se for o caso).
      }
      if (active) await openConversation({ kind: "equipe" });
    })();
    return () => {
      active = false;
    };
    // Só na abertura da tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(session)]);

  useEffect(() => {
    if (!conversationId) return;
    const unsubscribe = subscribeChatMessages(conversationId, (message) => {
      setMessages((current) => {
        if (current.some((m) => m.id === message.id)) return current;
        return [
          ...current,
          {
            ...message,
            senderName:
              peopleById.current.get(message.sender_id)?.display_name ??
              "Profissional",
            senderAvatarPath:
              peopleById.current.get(message.sender_id)?.avatar_path ??
              null,
          },
        ];
      });
      if (myId && message.sender_id !== myId) {
        void markChatRead(conversationId, myId);
      }
    });
    return unsubscribe;
  }, [conversationId, myId]);

  useEffect(() => {
    const timer = setTimeout(
      () => scrollRef.current?.scrollToEnd({ animated: true }),
      60,
    );
    return () => clearTimeout(timer);
  }, [messages.length, conversationId]);

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  async function onSend(text: string) {
    if (!conversationId || !myId || sending) return;
    setSending(true);
    try {
      const sent = await sendChatMessage(conversationId, myId, text);
      setMessages((current) =>
        current.some((m) => m.id === sent.id) ? current : [...current, sent],
      );
      setDraft("");
    } catch (e) {
      setDraft(text);
      toast(traduzErroChat(e), { status: "error" });
    } finally {
      setSending(false);
    }
  }

  function selectTarget(next: Target) {
    setTarget(next);
    void openConversation(next);
  }

  const targetLabel =
    target.kind === "equipe" ? "Equipe da clínica" : target.person.display_name;

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      edges={["top", "bottom"]}
    >
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* Cabeçalho no padrão do app: voltar flutuante, título centralizado. */}
        <View className="relative px-5 pt-[76px]">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            onPress={() => router.back()}
            className="absolute left-5 top-[36px] z-10 h-11 w-11 items-center justify-center rounded-full border border-border bg-surface active:opacity-70"
          >
            <MaterialSymbol
              name="arrow_back"
              size={22}
              color={colors.foreground}
            />
          </Pressable>
          <Text
            className="px-12 text-center text-[40px] font-bold text-foreground"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            Chat
          </Text>
          <Text className="mx-auto mt-1 max-w-[320px] text-center text-sm leading-5 text-muted">
            A equipe da clínica, num lugar só.
          </Text>
        </View>

        {/* Conversas: equipe + diretas com cada profissional ativa. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-5 max-h-[52px] flex-none"
          contentContainerClassName="gap-2 px-5"
          keyboardShouldPersistTaps="handled"
        >
          <ConversationChip
            label="Equipe"
            icon="groups_2"
            selected={target.kind === "equipe"}
            onPress={() => selectTarget({ kind: "equipe" })}
          />
          {people.map((person) => (
            <ConversationChip
              key={person.id}
              label={firstName(person.display_name)}
              personName={person.display_name}
              avatarPath={person.avatar_path}
              selected={
                target.kind === "direta" && target.person.id === person.id
              }
              onPress={() => selectTarget({ kind: "direta", person })}
            />
          ))}
        </ScrollView>

        <ScrollView
          ref={scrollRef}
          className="flex-1"
          contentContainerClassName="px-5 py-5"
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() =>
            scrollRef.current?.scrollToEnd({ animated: false })
          }
        >
          {loadingChat ? (
            <Text className="text-center text-sm text-muted">
              Abrindo a conversa…
            </Text>
          ) : error ? (
            <View className="gap-3">
              <EmptyState
                icon="forum"
                title="Chat ainda não ativado"
                description={error}
              />
              <Button
                size="lg"
                className="w-full"
                onPress={() => void openConversation(target)}
              >
                Tentar de novo
              </Button>
            </View>
          ) : messages.length === 0 ? (
            <EmptyState
              icon="chat_bubble"
              title={
                target.kind === "equipe"
                  ? "Nenhuma mensagem ainda"
                  : `Conversa com ${firstName(targetLabel)}`
              }
              description={
                target.kind === "equipe"
                  ? "Mande a primeira mensagem para a equipe."
                  : "Mande a primeira mensagem."
              }
            />
          ) : (
            <MessageGroup spacing="default">
              {messages.map((message) => {
                const mine = message.sender_id === myId;
                return (
                  <Message
                    key={message.id}
                    from={mine ? "user" : "assistant"}
                    animateIn
                  >
                    {mine ? null : (
                      <MessageAvatar>
                        <ProfileAvatar
                          name={message.senderName}
                          avatarPath={message.senderAvatarPath}
                          size={28}
                        />
                      </MessageAvatar>
                    )}
                    <MessageContent>
                      {mine || target.kind === "direta" ? null : (
                        <MessageHeader>
                          <Text className="text-[11px] font-semibold text-muted">
                            {message.senderName}
                          </Text>
                        </MessageHeader>
                      )}
                      <MessageBubble variant={mine ? "solid" : "soft"}>
                        {message.body ?? ""}
                      </MessageBubble>
                      <MessageFooter>
                        <Text
                          className="text-[11px] text-muted"
                          style={{ fontVariant: ["tabular-nums"] }}
                        >
                          {formatTime(message.created_at)}
                        </Text>
                      </MessageFooter>
                    </MessageContent>
                  </Message>
                );
              })}
            </MessageGroup>
          )}
        </ScrollView>

        <View className="px-4 pb-3 pt-1">
          <PromptInput
            value={draft}
            onValueChange={setDraft}
            onSubmit={(text) => void onSend(text)}
            placeholder={
              target.kind === "equipe"
                ? "Mensagem para a equipe…"
                : `Mensagem para ${firstName(targetLabel)}…`
            }
            accessibilityLabel="Mensagem do chat"
            disabled={loadingChat || Boolean(error) || !conversationId}
            loading={sending}
            maxLength={2000}
            multiline
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ConversationChip({
  label,
  icon,
  personName,
  avatarPath,
  selected,
  onPress,
}: {
  label: string;
  icon?: "groups_2";
  personName?: string;
  avatarPath?: string | null;
  selected: boolean;
  onPress: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Conversa: ${label}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`h-11 flex-row items-center gap-2 rounded-full border px-4 active:opacity-75 ${
        selected
          ? "border-transparent bg-primary"
          : "border-border bg-surface"
      }`}
    >
      {icon ? (
        <MaterialSymbol
          name={icon}
          size={20}
          color={selected ? colors.onPrimary : colors.primary}
          filled={selected}
        />
      ) : (
        <ProfileAvatar
          name={personName ?? label}
          avatarPath={avatarPath}
          size={24}
          fallbackBackground={selected ? "rgba(255,255,255,0.2)" : undefined}
          fallbackForeground={selected ? colors.onPrimary : undefined}
        />
      )}
      <Text
        className={`text-sm font-semibold ${
          selected ? "text-on-primary" : "text-foreground"
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

