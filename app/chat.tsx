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
import { formatDayMonth, formatTime, todayKey, dayKeyOf } from "../src/lib/dates";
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
  // Corrida ao trocar de conversa rápido: só a abertura mais recente vale,
  // senão uma resposta atrasada troca as mensagens (e o destino do envio)
  // por baixo do chip selecionado.
  const openSeq = useRef(0);
  const nearBottom = useRef(true);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const myId = profile?.id ?? session?.user.id;

  const openConversation = useCallback(
    async (next: Target) => {
      const seq = ++openSeq.current;
      setLoadingChat(true);
      setError(null);
      setConversationId(null);
      setMessages([]);
      setHasOlder(false);
      nearBottom.current = true;
      try {
        const id =
          next.kind === "equipe"
            ? await ensureTeamChat()
            : await ensureDirectChat(next.person.id);
        const loaded = await fetchChatMessages(id);
        if (seq !== openSeq.current) return;
        setConversationId(id);
        setMessages(loaded);
        setHasOlder(loaded.length >= 200);
        const last = loaded[loaded.length - 1];
        if (myId && last) void markChatRead(id, myId, last.created_at);
      } catch (e) {
        if (seq !== openSeq.current) return;
        setConversationId(null);
        setMessages([]);
        setError(traduzErroChat(e));
      } finally {
        if (seq === openSeq.current) setLoadingChat(false);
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
    // Só na abertura da tela (e se a conta trocar).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id]);

  useEffect(() => {
    if (!conversationId) return;
    const unsubscribe = subscribeChatMessages(
      conversationId,
      (message) => {
        setMessages((current) => {
          if (current.some((m) => m.id === message.id)) return current;
          const person = peopleById.current.get(message.sender_id);
          const detailed: ChatMessageDetailed = {
            ...message,
            senderName:
              person?.display_name ??
              (message.sender_id === myId
                ? (profile?.display_name ?? "Você")
                : "Profissional"),
            senderAvatarPath: person?.avatar_path ?? null,
          };
          // Insere na posição certa: evento atrasado não vai pro fim.
          const next = [...current, detailed].sort(
            (a, b) =>
              a.created_at.localeCompare(b.created_at) ||
              a.id.localeCompare(b.id),
          );
          return next;
        });
        if (myId && message.sender_id !== myId) {
          void markChatRead(conversationId, myId, message.created_at);
        }
      },
      () => {
        // Socket (re)conectou: recarrega e funde sem duplicar, cobrindo
        // o que chegou enquanto estava fora.
        void fetchChatMessages(conversationId)
          .then((loaded) => {
            setMessages((current) => {
              const known = new Set(current.map((m) => m.id));
              const fresh = loaded.filter((m) => !known.has(m.id));
              if (fresh.length === 0) return current;
              return [...current, ...fresh].sort(
                (a, b) =>
                  a.created_at.localeCompare(b.created_at) ||
                  a.id.localeCompare(b.id),
              );
            });
          })
          .catch(() => {});
      },
    );
    return unsubscribe;
    // profile só para o nome de reserva da própria mensagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, myId]);

  useEffect(() => {
    if (!nearBottom.current) return;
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
      nearBottom.current = true;
      // Só limpa se ela não digitou outra coisa enquanto enviava.
      setDraft((current) => (current.trim() === text.trim() ? "" : current));
    } catch (e) {
      setDraft((current) => (current.trim() ? current : text));
      toast(traduzErroChat(e), { status: "error" });
    } finally {
      setSending(false);
    }
  }

  async function loadOlder() {
    if (!conversationId || loadingOlder || messages.length === 0) return;
    setLoadingOlder(true);
    nearBottom.current = false;
    try {
      const oldest = messages[0];
      const older = await fetchChatMessages(conversationId, 200, {
        created_at: oldest.created_at,
        id: oldest.id,
      });
      setHasOlder(older.length >= 200);
      setMessages((current) => {
        const known = new Set(current.map((m) => m.id));
        return [...older.filter((m) => !known.has(m.id)), ...current];
      });
    } catch (e) {
      toast(traduzErroChat(e), { status: "error" });
    } finally {
      setLoadingOlder(false);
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
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top", "bottom"]}
    >
      <KeyboardAvoidingView
        className="flex-1"
        style={{ flex: 1 }}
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
          style={{ flexGrow: 0, flexShrink: 0, height: 52 }}
          className="mt-5"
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
          style={{ flex: 1, minHeight: 0 }}
          contentContainerClassName="px-5 py-5"
          keyboardShouldPersistTaps="handled"
          onScroll={({ nativeEvent }) => {
            const { contentOffset, contentSize, layoutMeasurement } =
              nativeEvent;
            nearBottom.current =
              contentSize.height - contentOffset.y - layoutMeasurement.height <
              120;
          }}
          scrollEventThrottle={64}
          onContentSizeChange={() => {
            // Só acompanha o fim quem já estava no fim; quem subiu pra
            // ler o histórico não é puxado de volta a cada mensagem.
            if (nearBottom.current) {
              scrollRef.current?.scrollToEnd({ animated: false });
            }
          }}
        >
          {loadingChat ? (
            <Text className="text-center text-sm text-muted">
              Abrindo a conversa…
            </Text>
          ) : error ? (
            <View className="gap-3">
              <EmptyState
                icon="forum"
                title={
                  error.includes("migration")
                    ? "Chat ainda não ativado"
                    : "Não deu para abrir a conversa"
                }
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
            <>
              {hasOlder ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="mb-3 self-center"
                  disabled={loadingOlder}
                  onPress={() => void loadOlder()}
                >
                  {loadingOlder ? "Carregando…" : "Mensagens anteriores"}
                </Button>
              ) : null}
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
                          {dayKeyOf(new Date(message.created_at)) ===
                          todayKey()
                            ? formatTime(message.created_at)
                            : `${formatDayMonth(dayKeyOf(new Date(message.created_at)))} · ${formatTime(message.created_at)}`}
                        </Text>
                      </MessageFooter>
                    </MessageContent>
                  </Message>
                );
              })}
            </MessageGroup>
            </>
          )}
        </ScrollView>

        <View
          className="px-4 pb-3 pt-1"
          style={{ flexGrow: 0, flexShrink: 0 }}
        >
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

