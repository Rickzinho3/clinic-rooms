import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { Redirect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  Text,
  useColorScheme,
  View,
  type ViewInstance,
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
import { Menu, MenuContent, MenuItem } from "../src/components/menu";
import {
  MessageBubble,
  MessageBubbleText,
} from "../src/components/message-bubble";
import { ProfileAvatar } from "../src/components/ProfileAvatar";
import { PromptInput } from "../src/components/prompt-input";
import { toast } from "../src/components/toast";
import { useAuth } from "../src/lib/auth";
import {
  CHAT_PHOTO_MAX_BYTES,
  deleteChatMessage,
  ensureDirectChat,
  ensureTeamChat,
  fetchChatMessage,
  fetchChatMessages,
  fetchChatPeople,
  bookingCardFromMessage,
  bookingCardText,
  fetchMyNextBooking,
  markChatRead,
  quotedFromMessage,
  removeChatPhoto,
  sendChatBookingCard,
  sendChatMessage,
  signedChatPhotoUrl,
  subscribeChatMessages,
  traduzErroChat,
  uploadChatPhoto,
  type ChatBookingCard,
  type ChatMessageDetailed,
  type ChatPerson,
} from "../src/lib/chat";
import { isSupabaseConfigured } from "../src/lib/config";
import {
  formatDayLong,
  formatDayMonth,
  formatTime,
  formatTimeRange,
  todayKey,
  dayKeyOf,
} from "../src/lib/dates";
import { palette } from "../src/lib/theme";

/**
 * Chat da equipe (0.11.0): conversa da equipe + conversas diretas com
 * cada profissional, em tempo real (Supabase Realtime), com os
 * componentes beUI Native message / message-bubble / prompt-input.
 * Segurar numa mensagem abre o menu flutuante do beUI (copiar, citar
 * e, nas próprias, deletar); arrastar a bolha também cita (onReply
 * do message-bubble). Apagar é soft delete: vira "Mensagem apagada"
 * para todas, ao vivo. Botão + do prompt-input (0.14.0): foto da
 * galeria, tirar foto e minha próxima reserva — desde a 0.15.0 ela
 * abre um card de confirmação e envia um card de agendamento no
 * chat (não texto no campo). Preparado para o futuro pedido de
 * troca pelo chat (kind 'troca') — ainda não implementado.
 */

interface PendingPhoto {
  uri: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
}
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
  // Citação em andamento (barra acima do prompt-input) e destaque da
  // mensagem original ao tocar numa citação.
  const [replyingTo, setReplyingTo] = useState<ChatMessageDetailed | null>(
    null,
  );
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto | null>(
    null,
  );
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  // Card de confirmação da minha próxima reserva (ação do botão +).
  const [pendingBooking, setPendingBooking] =
    useState<ChatBookingCard | null>(null);
  const [sendingBooking, setSendingBooking] = useState(false);
  const rowY = useRef(new Map<string, number>());
  const groupY = useRef(0);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const myId = profile?.id ?? session?.user.id;

  const openConversation = useCallback(
    async (next: Target) => {
      const seq = ++openSeq.current;
      setLoadingChat(true);
      setError(null);
      setConversationId(null);
      setMessages([]);
      setHasOlder(false);
      setReplyingTo(null);
      setHighlightedId(null);
      setPendingPhoto(null);
      setPendingBooking(null);
      rowY.current.clear();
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
          const quotedOriginal = message.reply_to_id
            ? current.find((m) => m.id === message.reply_to_id)
            : undefined;
          const detailed: ChatMessageDetailed = {
            ...message,
            reply_to_id: message.reply_to_id ?? null,
            deleted_at: message.deleted_at ?? null,
            attachment_path: message.attachment_path ?? null,
            attachment_width: message.attachment_width ?? null,
            attachment_height: message.attachment_height ?? null,
            senderName:
              person?.display_name ??
              (message.sender_id === myId
                ? (profile?.display_name ?? "Você")
                : "Profissional"),
            senderAvatarPath: person?.avatar_path ?? null,
            quoted: quotedOriginal
              ? quotedFromMessage(quotedOriginal)
              : null,
          };
          // Insere na posição certa: evento atrasado não vai pro fim.
          const next = [...current, detailed].sort(
            (a, b) =>
              a.created_at.localeCompare(b.created_at) ||
              a.id.localeCompare(b.id),
          );
          return next;
        });
        if (message.reply_to_id) {
          // Citada fora do carregado: busca o resumo e completa a bolha.
          void fetchChatMessage(message.id)
            .then((full) => {
              if (!full?.quoted) return;
              setMessages((current) =>
                current.map((m) =>
                  m.id === message.id && !m.quoted
                    ? { ...m, quoted: full.quoted }
                    : m,
                ),
              );
            })
            .catch(() => {});
        }
        if (myId && message.sender_id !== myId) {
          void markChatRead(conversationId, myId, message.created_at);
        }
      },
      () => {
        // Socket (re)conectou: recarrega e funde sem duplicar, cobrindo
        // o que chegou (ou foi apagado) enquanto estava fora.
        void fetchChatMessages(conversationId)
          .then((loaded) => {
            setMessages((current) => {
              const loadedById = new Map(loaded.map((m) => [m.id, m]));
              const merged = current.map((m) => loadedById.get(m.id) ?? m);
              const known = new Set(current.map((m) => m.id));
              const fresh = loaded.filter((m) => !known.has(m.id));
              if (fresh.length === 0 && merged.every((m, i) => m === current[i]))
                return current;
              return [...merged, ...fresh].sort(
                (a, b) =>
                  a.created_at.localeCompare(b.created_at) ||
                  a.id.localeCompare(b.id),
              );
            });
          })
          .catch(() => {});
      },
      (updated) => {
        // Apagar chega como UPDATE: a bolha vira "Mensagem apagada" e
        // quem citou essa mensagem passa a mostrar o mesmo.
        setMessages((current) =>
          current.map((m) => {
            let next = m;
            if (m.id === updated.id) {
              next = {
                ...next,
                body: updated.deleted_at ? null : updated.body,
                payload: updated.deleted_at ? {} : updated.payload,
                deleted_at: updated.deleted_at ?? null,
                attachment_path: updated.deleted_at
                  ? null
                  : (updated.attachment_path ?? next.attachment_path),
              };
            }
            if (m.quoted?.id === updated.id && updated.deleted_at) {
              next = {
                ...next,
                quoted: {
                  ...m.quoted,
                  body: null,
                  deleted_at: updated.deleted_at,
                  hasPhoto: false,
                },
              };
            }
            return next;
          }),
        );
        setReplyingTo((current) =>
          current?.id === updated.id && updated.deleted_at ? null : current,
        );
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
    if (!text.trim() && !pendingPhoto) return;
    const quoting = replyingTo;
    const photo = pendingPhoto;
    setSending(true);
    let uploadedPath: string | null = null;
    try {
      // Foto sobe primeiro; se o insert falhar, ela é removida.
      const attachment = photo
        ? {
            path: (uploadedPath = await uploadChatPhoto(
              conversationId,
              myId,
              photo.base64,
              photo.mimeType,
            )),
            width: photo.width,
            height: photo.height,
          }
        : null;
      const sent = await sendChatMessage(
        conversationId,
        myId,
        text,
        quoting?.id ?? null,
        attachment,
      );
      const complete =
        sent.quoted || !quoting
          ? sent
          : { ...sent, quoted: quotedFromMessage(quoting) };
      setMessages((current) =>
        current.some((m) => m.id === complete.id)
          ? current
          : [...current, complete],
      );
      nearBottom.current = true;
      setReplyingTo((current) =>
        current?.id === quoting?.id ? null : current,
      );
      // Só limpa se ela não digitou outra coisa enquanto enviava.
      setDraft((current) => (current.trim() === text.trim() ? "" : current));
      setPendingPhoto((current) => (current === photo ? null : current));
    } catch (e) {
      if (uploadedPath) void removeChatPhoto(uploadedPath);
      setDraft((current) => (current.trim() ? current : text));
      toast(traduzErroChat(e), { status: "error" });
    } finally {
      setSending(false);
    }
  }

  async function copyMessage(message: ChatMessageDetailed) {
    const card = bookingCardFromMessage(message);
    const text = message.body ?? (card ? bookingCardText(card) : null);
    if (!text) return;
    try {
      await Clipboard.setStringAsync(text);
      toast("Mensagem copiada", { status: "success" });
    } catch {
      toast("Não deu para copiar a mensagem", { status: "error" });
    }
  }

  function startReply(message: ChatMessageDetailed) {
    if (message.deleted_at) return;
    setReplyingTo(message);
  }

  async function deleteMessage(message: ChatMessageDetailed) {
    try {
      const deletedAt = await deleteChatMessage(message.id);
      // A foto sai do Storage também (a leitura já cai com o soft
      // delete, porque a policy exige mensagem viva apontando pra ela).
      if (message.attachment_path) {
        void removeChatPhoto(message.attachment_path);
      }
      setMessages((current) =>
        current.map((m) => {
          let next = m;
          if (m.id === message.id) {
            next = {
              ...next,
              body: null,
              payload: {},
              deleted_at: deletedAt,
              attachment_path: null,
            };
          }
          if (m.quoted?.id === message.id) {
            next = {
              ...next,
              quoted: {
                ...m.quoted,
                body: null,
                deleted_at: deletedAt,
                hasPhoto: false,
              },
            };
          }
          return next;
        }),
      );
      setReplyingTo((current) =>
        current?.id === message.id ? null : current,
      );
      toast("Mensagem apagada", { status: "info" });
    } catch (e) {
      toast(traduzErroChat(e), { status: "error" });
    }
  }

  async function pickPhoto(source: "galeria" | "camera") {
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast(
        source === "camera" ? "Sem acesso à câmera" : "Sem acesso às fotos",
        {
          description:
            source === "camera"
              ? "Libere a câmera nas configurações do aparelho para tirar uma foto no chat."
              : "Libere o acesso à galeria nas configurações do aparelho para enviar uma foto no chat.",
          status: "error",
        },
      );
      return;
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      quality: 0.8,
      base64: true,
    };
    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0];
    const mimeType = asset.mimeType ?? "image/jpeg";
    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      toast("Formato de foto não aceito", {
        description: "Escolha uma foto JPG, PNG ou WebP.",
        status: "error",
      });
      return;
    }
    if (!asset.base64) {
      toast("Não foi possível ler a foto", { status: "error" });
      return;
    }
    const approxBytes = Math.floor((asset.base64.length * 3) / 4);
    if ((asset.fileSize ?? approxBytes) > CHAT_PHOTO_MAX_BYTES) {
      toast("Foto muito grande", {
        description: "O limite é 5 MB por foto no chat.",
        status: "error",
      });
      return;
    }
    setPendingPhoto({
      uri: asset.uri,
      base64: asset.base64,
      mimeType,
      width: asset.width,
      height: asset.height,
    });
  }

  async function openBookingConfirm() {
    if (!myId) return;
    try {
      const booking = await fetchMyNextBooking(myId);
      if (!booking) {
        toast("Nenhuma reserva futura", {
          description: "Você não tem reserva confirmada daqui pra frente.",
          status: "info",
        });
        return;
      }
      // Card de confirmação: nada vai pro chat antes de enviar aqui.
      setPendingBooking(booking);
    } catch (e) {
      toast(traduzErroChat(e), { status: "error" });
    }
  }

  async function confirmBookingCard() {
    if (!conversationId || !pendingBooking || sendingBooking) return;
    const booking = pendingBooking;
    const quoting = replyingTo;
    setSendingBooking(true);
    try {
      const sent = await sendChatBookingCard(
        conversationId,
        booking.bookingId,
        quoting?.id ?? null,
      );
      const complete =
        sent.quoted || !quoting
          ? sent
          : { ...sent, quoted: quotedFromMessage(quoting) };
      setMessages((current) =>
        current.some((m) => m.id === complete.id)
          ? current
          : [...current, complete],
      );
      nearBottom.current = true;
      setPendingBooking(null);
      setReplyingTo((current) =>
        current?.id === quoting?.id ? null : current,
      );
    } catch (e) {
      // Mantém o card aberto para tentar de novo; o erro real aparece.
      toast(traduzErroChat(e), { status: "error" });
    } finally {
      setSendingBooking(false);
    }
  }

  function onPromptAction(action: string) {
    if (action === "foto-galeria") void pickPhoto("galeria");
    else if (action === "foto-camera") void pickPhoto("camera");
    else if (action === "minha-reserva") void openBookingConfirm();
  }

  function goToQuoted(quotedId: string) {
    const y = rowY.current.get(quotedId);
    if (y === undefined) {
      toast("A mensagem original não está carregada aqui", {
        description: "Use “Mensagens anteriores” para carregá-la.",
        status: "info",
      });
      return;
    }
    nearBottom.current = false;
    scrollRef.current?.scrollTo({
      y: Math.max(0, groupY.current + y - 120),
      animated: true,
    });
    setHighlightedId(quotedId);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightedId(null), 1800);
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
            <View
              onLayout={({ nativeEvent }) => {
                groupY.current = nativeEvent.layout.y;
              }}
            >
              <MessageGroup spacing="default">
                {messages.map((message) => (
                  <ChatMessageRow
                    key={message.id}
                    message={message}
                    mine={message.sender_id === myId}
                    showSender={
                      message.sender_id !== myId && target.kind !== "direta"
                    }
                    highlighted={highlightedId === message.id}
                    onLayoutY={(y) => rowY.current.set(message.id, y)}
                    onCopy={() => void copyMessage(message)}
                    onReply={() => startReply(message)}
                    onDelete={() => void deleteMessage(message)}
                    onQuotePress={goToQuoted}
                    onPhotoPress={setViewingPhoto}
                  />
                ))}
              </MessageGroup>
            </View>
            </>
          )}
        </ScrollView>

        <View
          className="px-4 pb-3 pt-1"
          style={{ flexGrow: 0, flexShrink: 0 }}
        >
          {replyingTo ? (
            <View
              className="mb-2 flex-row items-center gap-2 rounded-2xl border border-border bg-surface py-2 pl-3 pr-1.5"
              style={{ borderLeftWidth: 3, borderLeftColor: colors.primary }}
            >
              <MaterialSymbol
                name="reply"
                size={18}
                color={colors.primary}
              />
              <View className="min-w-0 flex-1">
                <Text
                  className="text-[11px] font-semibold text-primary"
                  numberOfLines={1}
                >
                  Respondendo a{" "}
                  {replyingTo.sender_id === myId
                    ? "você"
                    : firstName(replyingTo.senderName)}
                </Text>
                <Text className="text-[13px] text-muted" numberOfLines={1}>
                  {replyingTo.body ??
                    (() => {
                      const card = bookingCardFromMessage(replyingTo);
                      return card
                        ? bookingCardText(card)
                        : replyingTo.attachment_path
                          ? "Foto"
                          : "";
                    })()}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancelar citação"
                onPress={() => setReplyingTo(null)}
                className="h-9 w-9 items-center justify-center rounded-full active:opacity-70"
              >
                <MaterialSymbol
                  name="close"
                  size={18}
                  color={colors.muted}
                />
              </Pressable>
            </View>
          ) : null}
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
            actions={[
              {
                value: "foto-galeria",
                label: "Foto da galeria",
                description: "Enviar uma foto nesta conversa",
                icon: (
                  <MaterialSymbol
                    name="photo_library"
                    size={20}
                    color={colors.primary}
                  />
                ),
              },
              {
                value: "foto-camera",
                label: "Tirar foto",
                description: "Fotografar e enviar nesta conversa",
                icon: (
                  <MaterialSymbol
                    name="photo_camera"
                    size={20}
                    color={colors.primary}
                  />
                ),
              },
              {
                value: "minha-reserva",
                label: "Minha próxima reserva",
                description: "Confirma os dados e envia um card no chat",
                icon: (
                  <MaterialSymbol
                    name="event_available"
                    size={20}
                    color={colors.primary}
                  />
                ),
              },
            ]}
            onAction={onPromptAction}
            attachments={
              pendingPhoto
                ? [
                    {
                      id: "foto",
                      label: "Foto pronta para enviar",
                      icon: (
                        <Image
                          source={{ uri: pendingPhoto.uri }}
                          accessibilityLabel="Foto escolhida para enviar"
                          style={{ width: 28, height: 28, borderRadius: 8 }}
                        />
                      ),
                    },
                  ]
                : []
            }
            onRemoveAttachment={() => setPendingPhoto(null)}
          />
        </View>
      </KeyboardAvoidingView>
      <Modal
        visible={Boolean(pendingBooking)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!sendingBooking) setPendingBooking(null);
        }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.45)",
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 24,
          }}
        >
          <View
            className="w-full max-w-[420px] rounded-[28px] border border-border bg-surface p-5"
            style={{ backgroundColor: colors.surface }}
          >
            <Text className="text-center text-xl font-bold text-foreground">
              Enviar minha próxima reserva?
            </Text>
            <Text className="mb-4 mt-1 text-center text-sm leading-5 text-muted">
              Confira os dados. Ao enviar, o card aparece nesta conversa
              para todo mundo.
            </Text>
            {pendingBooking ? (
              <BookingCardView card={pendingBooking} mine={false} confirm />
            ) : null}
            <View className="mt-5 flex-row gap-3">
              <Button
                size="lg"
                variant="outline"
                className="flex-1"
                disabled={sendingBooking}
                onPress={() => setPendingBooking(null)}
              >
                Cancelar
              </Button>
              <Button
                size="lg"
                className="flex-1"
                disabled={sendingBooking}
                onPress={() => void confirmBookingCard()}
              >
                {sendingBooking ? "Enviando…" : "Enviar"}
              </Button>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={Boolean(viewingPhoto)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewingPhoto(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.92)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {viewingPhoto ? (
            <Image
              source={{ uri: viewingPhoto }}
              accessibilityLabel="Foto da mensagem ampliada"
              resizeMode="contain"
              style={{ width: "100%", height: "100%" }}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar foto"
            onPress={() => setViewingPhoto(null)}
            style={{
              position: "absolute",
              top: 56,
              right: 20,
              height: 44,
              width: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,255,255,0.16)",
            }}
          >
            <MaterialSymbol name="close" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

/**
 * Uma mensagem do chat: bolha beUI com menu flutuante ao segurar
 * (copiar/citar/deletar), arrastar para citar, citação embutida
 * acima do corpo e estado "Mensagem apagada".
 */
function ChatMessageRow({
  message,
  mine,
  showSender,
  highlighted,
  onLayoutY,
  onCopy,
  onReply,
  onDelete,
  onQuotePress,
  onPhotoPress,
}: {
  message: ChatMessageDetailed;
  mine: boolean;
  showSender: boolean;
  highlighted: boolean;
  onLayoutY: (y: number) => void;
  onCopy: () => void;
  onReply: () => void;
  onDelete: () => void;
  onQuotePress: (quotedId: string) => void;
  onPhotoPress: (url: string) => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const [menuOpen, setMenuOpen] = useState(false);
  const anchorRef = useRef<ViewInstance>(null);
  const deleted = Boolean(message.deleted_at);
  const quoted = message.quoted;
  const bookingCard = deleted ? null : bookingCardFromMessage(message);
  // Com card, a bolha é ghost (sem fundo primário): a citação usa as
  // cores de superfície para continuar legível nos dois temas.
  const quotedOnPrimary = mine && !bookingCard;

  return (
    <View
      onLayout={({ nativeEvent }) => onLayoutY(nativeEvent.layout.y)}
      style={{
        marginHorizontal: -8,
        paddingHorizontal: 8,
        marginVertical: -6,
        paddingVertical: 6,
        borderRadius: 18,
        backgroundColor: highlighted ? colors.primarySoft : "transparent",
      }}
    >
      <Message from={mine ? "user" : "assistant"} animateIn>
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
          {showSender ? (
            <MessageHeader>
              <Text className="text-[11px] font-semibold text-muted">
                {message.senderName}
              </Text>
            </MessageHeader>
          ) : null}
          <Menu
            open={menuOpen}
            onOpenChange={setMenuOpen}
            anchorRef={anchorRef}
          >
            <View ref={anchorRef} collapsable={false}>
              <MessageBubble
                // Card de reserva é a própria superfície (ghost, sem
                // bolha por trás): fundo duplo com altura medida em
                // outra largura fazia o card vazar por baixo da bolha.
                variant={
                  deleted
                    ? "outline"
                    : bookingCard
                      ? "ghost"
                      : mine
                        ? "solid"
                        : "soft"
                }
                onLongPress={
                  deleted ? undefined : () => setMenuOpen(true)
                }
                onReply={deleted ? undefined : onReply}
                accessibilityLabel={
                  deleted
                    ? "Mensagem apagada"
                    : bookingCard
                      ? bookingCardText(bookingCard)
                      : `Mensagem de ${message.senderName}`
                }
                accessibilityHint={
                  deleted
                    ? undefined
                    : "Segure para copiar, citar ou deletar"
                }
              >
                {quoted ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Citação de ${quoted.senderName}. Toque para ir à mensagem original`}
                    onPress={() => onQuotePress(quoted.id)}
                    onLongPress={
                      deleted ? undefined : () => setMenuOpen(true)
                    }
                    style={{
                      borderLeftWidth: 3,
                      borderLeftColor: quotedOnPrimary
                        ? colors.onPrimary
                        : colors.primary,
                      backgroundColor: quotedOnPrimary
                        ? "rgba(255,255,255,0.18)"
                        : colors.primarySoft,
                      borderRadius: 10,
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      marginBottom: 6,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 11,
                        fontWeight: "700",
                        color: quotedOnPrimary ? colors.onPrimary : colors.primary,
                      }}
                    >
                      {quoted.senderName}
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={{
                        fontSize: 12.5,
                        lineHeight: 17,
                        fontStyle: quoted.deleted_at ? "italic" : "normal",
                        color: quotedOnPrimary ? colors.onPrimary : colors.muted,
                      }}
                    >
                      {quoted.deleted_at
                        ? "Mensagem apagada"
                        : (quoted.body ?? (quoted.hasPhoto ? "Foto" : ""))}
                    </Text>
                  </Pressable>
                ) : null}
                {deleted ? (
                  <View className="flex-row items-center gap-1.5">
                    <MaterialSymbol
                      name="block"
                      size={15}
                      color={colors.muted}
                    />
                    <Text
                      className="text-sm italic text-muted"
                      style={{ lineHeight: 24 }}
                    >
                      Mensagem apagada
                    </Text>
                  </View>
                ) : (
                  <>
                    {message.attachment_path ? (
                      <ChatPhoto
                        path={message.attachment_path}
                        width={message.attachment_width}
                        height={message.attachment_height}
                        onPress={onPhotoPress}
                        onLongPress={() => setMenuOpen(true)}
                      />
                    ) : null}
                    {bookingCard ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={bookingCardText(bookingCard)}
                        accessibilityHint="Segure para copiar, citar ou deletar"
                        onLongPress={() => setMenuOpen(true)}
                        style={{ width: "100%" }}
                      >
                        <BookingCardView card={bookingCard} mine={mine} />
                      </Pressable>
                    ) : null}
                    {message.body ? (
                      <MessageBubbleText>{message.body}</MessageBubbleText>
                    ) : null}
                  </>
                )}
              </MessageBubble>
            </View>
            <MenuContent align={mine ? "end" : "start"} width={220}>
              {message.body || bookingCard ? (
                <MenuItem
                  icon={
                    <MaterialSymbol
                      name="content_copy"
                      size={18}
                      color={colors.muted}
                    />
                  }
                  onSelect={onCopy}
                >
                  Copiar
                </MenuItem>
              ) : null}
              <MenuItem
                icon={
                  <MaterialSymbol
                    name="reply"
                    size={18}
                    color={colors.muted}
                  />
                }
                onSelect={onReply}
              >
                Citar
              </MenuItem>
              {mine ? (
                <MenuItem
                  destructive
                  icon={
                    <MaterialSymbol
                      name="delete"
                      size={18}
                      color={colors.destructive}
                    />
                  }
                  onSelect={onDelete}
                >
                  Deletar
                </MenuItem>
              ) : null}
            </MenuContent>
          </Menu>
          <MessageFooter>
            <Text
              className="text-[11px] text-muted"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {dayKeyOf(new Date(message.created_at)) === todayKey()
                ? formatTime(message.created_at)
                : `${formatDayMonth(dayKeyOf(new Date(message.created_at)))} · ${formatTime(message.created_at)}`}
            </Text>
          </MessageFooter>
        </MessageContent>
      </Message>
    </View>
  );
}

/**
 * Card de agendamento (0.15.0): nome da profissional, sala,
 * modalidade, dia e horário. Usado na bolha do chat e no card de
 * confirmação antes de enviar (confirm = fundo da superfície).
 */
function BookingCardView({
  card,
  mine,
  confirm = false,
}: {
  card: ChatBookingCard;
  mine: boolean;
  confirm?: boolean;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const day = formatDayLong(dayKeyOf(new Date(card.startsAt)));
  const time = formatTimeRange(card.startsAt, card.endsAt);
  const foreground = confirm
    ? colors.foreground
    : mine
      ? colors.onPrimary
      : colors.foreground;
  const muted = confirm
    ? colors.muted
    : mine
      ? colors.onPrimary
      : colors.muted;
  const accent = confirm
    ? colors.primary
    : mine
      ? colors.onPrimary
      : colors.primary;
  return (
    <View
      style={{
        // Largura definida (100% da bolha ghost) para a altura ser
        // medida já na largura final: com minWidth solto, a data
        // quebrava em 2 linhas depois da medição e o card vazava
        // por baixo do fundo da bolha.
        width: "100%",
        maxWidth: "100%",
        borderRadius: 18,
        borderWidth: 1,
        borderColor: confirm
          ? colors.border
          : mine
            ? colors.primary
            : colors.border,
        backgroundColor: confirm
          ? colors.primarySoft
          : mine
            ? colors.primary
            : colors.surface,
        paddingHorizontal: 14,
        paddingVertical: 12,
        gap: 8,
      }}
    >
      <View className="flex-row w-70 items-center gap-2.5">
        <View
          style={{
            height: 38,
            width: 38,
            borderRadius: 19,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: confirm
              ? colors.surface
              : mine
                ? "rgba(255,255,255,0.22)"
                : colors.primarySoft,
          }}
        >
          <MaterialSymbol name="event_available" size={21} color={accent} />
        </View>
        <View className="min-w-0 flex-1">
          <Text
            numberOfLines={1}
            style={{ fontSize: 11, fontWeight: "700", color: accent }}
          >
            PRÓXIMA RESERVA
          </Text>
          <Text
            numberOfLines={2}
            style={{
              fontSize: 16,
              lineHeight: 20,
              fontWeight: "800",
              color: foreground,
            }}
          >
            {card.professionalName}
          </Text>
        </View>
      </View>
      <View style={{ gap: 5 }}>
        <BookingCardRow
          icon="meeting_room"
          text={
            card.roomTypeName
              ? `${card.roomName} · ${card.roomTypeName}`
              : card.roomName
          }
          color={foreground}
          iconColor={accent}
        />
        <BookingCardRow
          icon="calendar_month"
          text={day}
          color={foreground}
          iconColor={accent}
        />
        <BookingCardRow
          icon="schedule"
          text={time}
          color={muted}
          iconColor={accent}
        />
      </View>
    </View>
  );
}

function BookingCardRow({
  icon,
  text,
  color,
  iconColor,
}: {
  icon: "meeting_room" | "calendar_month" | "schedule";
  text: string;
  color: string;
  iconColor: string;
}) {
  return (
    <View className="flex-row items-center gap-2">
      <MaterialSymbol name={icon} size={17} color={iconColor} />
      <Text
        numberOfLines={2}
        style={{ flex: 1, fontSize: 13.5, lineHeight: 18, color }}
      >
        {text}
      </Text>
    </View>
  );
}

/**
 * Foto da mensagem: URL assinada do bucket privado, proporção real
 * (limitada para não esticar a bolha), toque amplia e segurar abre
 * o mesmo menu da mensagem.
 */
function ChatPhoto({
  path,
  width,
  height,
  onPress,
  onLongPress,
}: {
  path: string;
  width: number | null;
  height: number | null;
  onPress: (url: string) => void;
  onLongPress: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void signedChatPhotoUrl(path).then((signed) => {
      if (!active) return;
      if (signed) setUrl(signed);
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [path]);
  const ratio =
    width && height ? Math.min(1.6, Math.max(0.6, width / height)) : 4 / 3;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Foto da mensagem. Toque para ampliar"
      accessibilityHint="Segure para citar ou deletar"
      onPress={() => {
        if (url) onPress(url);
      }}
      onLongPress={onLongPress}
      style={{
        width: 220,
        aspectRatio: ratio,
        borderRadius: 14,
        overflow: "hidden",
        backgroundColor: colors.primarySoft,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 4,
      }}
    >
      {url ? (
        <Image
          source={{ uri: url }}
          accessibilityLabel="Foto enviada no chat"
          resizeMode="cover"
          style={{ width: "100%", height: "100%" }}
          onError={() => setFailed(true)}
        />
      ) : (
        <MaterialSymbol
          name="image"
          size={28}
          color={failed ? colors.destructive : colors.primary}
        />
      )}
    </Pressable>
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

