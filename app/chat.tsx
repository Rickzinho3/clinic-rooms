import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { Redirect, useRouter } from "expo-router";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { BootScreen } from "../src/components/BootScreen";
import { Button } from "../src/components/button";
import { EmptyState } from "../src/components/EmptyState";
import { Loader } from "../src/components/loader";
import {
  MaterialSymbol,
  type MaterialSymbolName,
} from "../src/components/MaterialSymbol";
import { Menu, MenuContent, MenuItem } from "../src/components/menu";
import { ProfileAvatar } from "../src/components/ProfileAvatar";
import { PromptInput } from "../src/components/prompt-input";
import { toast } from "../src/components/toast";
import { useAuth } from "../src/lib/auth";
import {
  CHAT_PHOTO_MAX_BYTES,
  bookingCardFromMessage,
  bookingCardText,
  deleteChatMessage,
  ensureDirectChat,
  ensureTeamChat,
  fetchChatConversationList,
  fetchChatMessage,
  fetchChatMessages,
  fetchChatParticipantsReadAt,
  fetchChatPeople,
  fetchMyNextBooking,
  isReadByAllOthers,
  markChatRead,
  quotedFromMessage,
  removeChatPhoto,
  sendChatBookingCard,
  sendChatMessage,
  signedChatPhotoUrl,
  subscribeChatList,
  subscribeChatMessages,
  subscribeChatParticipantsRead,
  traduzErroChat,
  uploadChatPhoto,
  type ChatBookingCard,
  type ChatConversationSummary,
  type ChatMessageDetailed,
  type ChatPerson,
} from "../src/lib/chat";
import { isSupabaseConfigured } from "../src/lib/config";
import {
  dayKeyOf,
  formatDayFull,
  formatDayLong,
  formatDayMonth,
  formatTime,
  formatTimeRange,
  formatWeekdayLong,
  formatWeekdayShort,
  todayKey,
  type DayKey,
} from "../src/lib/dates";
import { palette } from "../src/lib/theme";
import { roleLabel } from "../src/lib/types";

/**
 * Chat estilo WhatsApp (0.24.0): abre na lista de conversas (equipe +
 * diretas, última mensagem, horário e bolha de não lidas) e a conversa
 * aberta tem balões, ticks de leitura, separadores de data e fundo no
 * padrão do WhatsApp. O cabeçalho da lista é o do redesign do Henrique
 * (título grande centralizado + Voltar em pílula, 0.23.0) — o chat muda
 * por cima dele. Segurar numa mensagem abre o menu flutuante do beUI
 * (copiar, citar e, nas próprias, deletar); arrastar a bolha também
 * cita. Apagar é soft delete: vira "Mensagem apagada" para todas, ao
 * vivo. Botão + do prompt-input: foto da galeria, tirar foto e minha
 * próxima reserva (card de confirmação + card no chat). Push com o app
 * fechado continua futuro — nada aqui promete isso.
 *
 * Os balões são customizados nesta tela (não usam message/message-bubble
 * do beUI): era a cadeia shrink-to-fit da bolha ghost do beUI que fazia
 * o card de reserva colapsar para a largura mínima e quebrar o texto
 * letra a letra. Aqui a largura do balão é definida (máx. 82% da área
 * útil; card e foto com largura em dp), então nada colapsa.
 */

/**
 * Cores do WhatsApp adaptadas, só nesta tela (constantes locais de
 * propósito: a identidade do app continua sendo a palette do tema).
 */
const WA = {
  light: {
    bg: "#ECE5DD",
    header: "#FFFFFF",
    mine: "#D9FDD3",
    other: "#FFFFFF",
    text: "#111B21",
    muted: "#667781",
    quoteMine: "#C6EFC0",
    quoteOther: "#F0F2F5",
    cardMine: "#C6EFC0",
    cardOther: "#F0F2F5",
    cardIconMine: "rgba(255,255,255,0.55)",
    cardIconOther: "#FFFFFF",
    datePill: "#FFFFFF",
    green: "#00A884",
    tickBlue: "#53BDEB",
    highlight: "rgba(0,168,132,0.16)",
  },
  dark: {
    bg: "#0B141A",
    header: "#1F2C34",
    mine: "#005C4B",
    other: "#1F2C34",
    text: "#E9EDEF",
    muted: "#8696A0",
    quoteMine: "#025144",
    quoteOther: "#182229",
    cardMine: "#025144",
    cardOther: "#2A3942",
    cardIconMine: "rgba(0,0,0,0.22)",
    cardIconOther: "rgba(255,255,255,0.08)",
    datePill: "#182229",
    green: "#00A884",
    tickBlue: "#53BDEB",
    highlight: "rgba(0,168,132,0.28)",
  },
} as const;

/** Cor do nome no grupo, por pessoa (hash do sender_id), legível nos dois temas. */
const NAME_COLORS = {
  light: [
    "#C2185B",
    "#7B1FA2",
    "#303F9F",
    "#00796B",
    "#E65100",
    "#5D4037",
    "#1565C0",
    "#AD1457",
  ],
  dark: [
    "#F48FB1",
    "#CE93D8",
    "#9FA8DA",
    "#80CBC4",
    "#FFAB91",
    "#BCAAA4",
    "#90CAF9",
    "#F8BBD0",
  ],
} as const;

function nameColor(senderId: string, scheme: "light" | "dark"): string {
  let hash = 0;
  for (let i = 0; i < senderId.length; i += 1) {
    hash = (hash * 31 + senderId.charCodeAt(i)) >>> 0;
  }
  const colors = NAME_COLORS[scheme];
  return colors[hash % colors.length];
}

interface PendingPhoto {
  uri: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
}
type Target = { kind: "equipe" } | { kind: "direta"; person: ChatPerson };

interface ListEntry {
  key: string;
  target: Target;
  title: string;
  person: ChatPerson | null;
  summary: ChatConversationSummary | null;
}

export default function Chat() {
  const router = useRouter();
  const { loading, session, profile } = useAuth();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const wa = WA[scheme];

  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [summaries, setSummaries] = useState<ChatConversationSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  // null = lista de conversas; preenchido = conversa aberta.
  const [selected, setSelected] = useState<Target | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageDetailed[]>([]);
  const [participantsReadAt, setParticipantsReadAt] = useState<
    Record<string, string | null>
  >({});
  const [draft, setDraft] = useState("");
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const peopleById = useRef(new Map<string, ChatPerson>());
  // Corrida ao trocar de conversa rápido: só a abertura mais recente vale,
  // senão uma resposta atrasada troca as mensagens (e o destino do envio)
  // por baixo da conversa selecionada.
  const openSeq = useRef(0);
  const listSeq = useRef(0);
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

  const loadList = useCallback(
    async (mode: "initial" | "silent" | "refresh" = "silent") => {
      if (!myId) return;
      const seq = ++listSeq.current;
      if (mode === "initial") setListLoading(true);
      if (mode === "refresh") setRefreshing(true);
      const [peopleResult, summariesResult] = await Promise.allSettled([
        fetchChatPeople(),
        fetchChatConversationList(myId),
      ]);
      if (seq !== listSeq.current) return;
      let nextError: string | null = null;
      if (peopleResult.status === "fulfilled") {
        peopleById.current = new Map(
          peopleResult.value.map((p) => [p.id, p]),
        );
        setPeople(peopleResult.value.filter((p) => p.id !== myId));
      } else {
        nextError = traduzErroChat(peopleResult.reason);
      }
      if (summariesResult.status === "fulfilled") {
        setSummaries(summariesResult.value);
      } else {
        nextError = traduzErroChat(summariesResult.reason);
      }
      setListError(nextError);
      setListLoading(false);
      setRefreshing(false);
    },
    [myId],
  );

  useEffect(() => {
    if (!session) return;
    // listLoading já nasce true; "initial" fica para o botão de tentar
    // de novo. O realtime abaixo
    void (async () => {
      await loadList("silent");
    })();
    // Só na abertura da tela (e se a conta trocar); o realtime
    // mantém a lista viva depois disso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id]);

  // Lista ao vivo: mensagem nova/alterada ou meu last_read_at mudando
  // recarregam os resumos com debounce.
  useEffect(() => {
    if (!myId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let unsubscribe: (() => void) | null = null;
    try {
      unsubscribe = subscribeChatList(myId, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void loadList("silent"), 500);
      });
    } catch {
      // Sem Supabase a lista mostra o erro da carga; nada a assinar.
    }
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe?.();
    };
  }, [loadList, myId]);

  const openConversation = useCallback(
    async (next: Target, summary?: ChatConversationSummary | null) => {
      const seq = ++openSeq.current;
      setSelected(next);
      setLoadingChat(true);
      setError(null);
      setConversationId(null);
      setMessages([]);
      setParticipantsReadAt(summary?.participantsReadAt ?? {});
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
        const [loaded, readAt] = await Promise.all([
          fetchChatMessages(id),
          // Ticks: se a consulta de leitura falhar, usa o resumo da
          // lista em vez de quebrar a abertura da conversa.
          fetchChatParticipantsReadAt(id).catch(
            () => summary?.participantsReadAt ?? {},
          ),
        ]);
        if (seq !== openSeq.current) return;
        setConversationId(id);
        setMessages(loaded);
        setParticipantsReadAt(readAt);
        setHasOlder(loaded.length >= 200);
        // Abrir zera as não lidas desta conversa (lista e selo).
        setSummaries((current) =>
          current.map((s) =>
            s.conversationId === id ? { ...s, unreadCount: 0 } : s,
          ),
        );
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

  const backToList = useCallback(() => {
    openSeq.current += 1;
    const last = messages[messages.length - 1];
    if (conversationId && myId && last) {
      void markChatRead(conversationId, myId, last.created_at);
    }
    setSelected(null);
    setConversationId(null);
    setMessages([]);
    setError(null);
    setReplyingTo(null);
    setPendingPhoto(null);
    setPendingBooking(null);
    setHighlightedId(null);
    void loadList("silent");
  }, [conversationId, loadList, messages, myId]);

  // Botão voltar do Android dentro da conversa volta para a lista,
  // como no WhatsApp — não sai do chat.
  const backToListRef = useRef(backToList);
  useEffect(() => {
    backToListRef.current = backToList;
  });
  useEffect(() => {
    if (!selected) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      backToListRef.current();
      return true;
    });
    return () => sub.remove();
  }, [selected]);

  useEffect(() => {
    if (!conversationId) return;
    // last_read_at só avança: uma resposta atrasada não rebaixa o tick.
    const mergeReadAt = (next: Record<string, string | null>) => {
      setParticipantsReadAt((current) => {
        let changed = false;
        const merged = { ...current };
        for (const [userId, readAt] of Object.entries(next)) {
          const existing = merged[userId];
          if (
            readAt &&
            (!existing ||
              new Date(readAt).getTime() > new Date(existing).getTime())
          ) {
            merged[userId] = readAt;
            changed = true;
          } else if (!(userId in merged)) {
            merged[userId] = readAt;
            changed = true;
          }
        }
        return changed ? merged : current;
      });
    };
    const refreshReadAt = () => {
      void fetchChatParticipantsReadAt(conversationId)
        .then(mergeReadAt)
        .catch(() => {});
    };
    const unsubscribeMessages = subscribeChatMessages(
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
        refreshReadAt();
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
    // Tick azul ao vivo: assinatura de chat_participants + consulta
    // periódica leve enquanto a conversa está aberta (a tabela ainda
    // não está na publicação realtime — ver subscribeChatList).
    const unsubscribeRead = subscribeChatParticipantsRead(
      conversationId,
      (userId, readAt) => mergeReadAt({ [userId]: readAt }),
    );
    const poll = setInterval(refreshReadAt, 20000);
    return () => {
      unsubscribeMessages();
      unsubscribeRead();
      clearInterval(poll);
    };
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

  // Linhas da lista: equipe + cada profissional ativa (mesmo sem
  // conversa ainda — ela só nasce ao abrir) + diretas existentes com
  // quem não está mais ativa, para nenhuma não lida sumir da lista.
  const entries = useMemo<ListEntry[]>(() => {
    const teamSummary =
      summaries.find((s) => s.kind === "equipe") ?? null;
    const list: ListEntry[] = [
      {
        key: "equipe",
        target: { kind: "equipe" },
        title: "Equipe da clínica",
        person: null,
        summary: teamSummary,
      },
    ];
    for (const person of people) {
      list.push({
        key: person.id,
        target: { kind: "direta", person },
        title: person.display_name,
        person,
        summary:
          summaries.find(
            (s) => s.kind === "direta" && s.otherPersonId === person.id,
          ) ?? null,
      });
    }
    for (const summary of summaries) {
      if (
        summary.kind !== "direta" ||
        !summary.otherPersonId ||
        summary.otherPersonId === myId ||
        people.some((p) => p.id === summary.otherPersonId)
      ) {
        continue;
      }
      const title =
        summary.lastMessage?.sender_id === summary.otherPersonId
          ? summary.lastMessage.senderName
          : "Profissional";
      const person: ChatPerson = {
        id: summary.otherPersonId,
        display_name: title,
        role: "profissional",
        avatar_path: null,
      };
      list.push({
        key: summary.otherPersonId,
        target: { kind: "direta", person },
        title,
        person,
        summary,
      });
    }
    // Com mensagem: mais recente primeiro. Sem mensagem depois —
    // equipe primeiro, depois alfabético.
    return list.sort((a, b) => {
      const aAt = a.summary?.lastMessage?.created_at;
      const bAt = b.summary?.lastMessage?.created_at;
      if (aAt && bAt) return bAt.localeCompare(aAt);
      if (aAt) return -1;
      if (bAt) return 1;
      if (a.target.kind === "equipe") return -1;
      if (b.target.kind === "equipe") return 1;
      return a.title.localeCompare(b.title, "pt-BR");
    });
  }, [myId, people, summaries]);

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

  const selectedLabel =
    selected?.kind === "equipe"
      ? "Equipe da clínica"
      : (selected?.person.display_name ?? "");
  const selectedSummary = selected
    ? (entries.find(
        (entry) =>
          entry.target.kind === selected.kind &&
          (selected.kind === "equipe" ||
            (entry.target.kind === "direta" &&
              entry.target.person.id === selected.person.id)),
      )?.summary ?? null)
    : null;
  const participantCount = Object.keys(participantsReadAt).length;
  const selectedSubtitle =
    selected?.kind === "equipe"
      ? participantCount > 0
        ? `${participantCount} ${participantCount === 1 ? "participante" : "participantes"}`
        : `${people.length + 1} participantes`
      : selected
        ? roleLabel(selected.person.role)
        : "";

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      style={{
        flex: 1,
        backgroundColor: selected ? wa.bg : colors.background,
      }}
      edges={["top", "bottom"]}
    >
      {selected === null ? (
        <>
          {/* Cabeçalho no padrão do app: voltar flutuante, título centralizado. */}
          <View className="relative px-5 pt-[76px]">
            <Text
              className="px-12 text-center text-[40px] font-bold text-foreground"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              Chat
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            onPress={() => router.back()}
            className="ml-5 h-11 w-25 flex-row gap-2 px-2 pr-3 items-center justify-center rounded-full border border-border bg-surface active:opacity-70"
          >
            <MaterialSymbol
              name="chevron_left"
              size={30}
              color={colors.foreground}
            />
            <Text className="text-foreground">Voltar</Text>
          </Pressable>

          {listError && people.length > 0 ? (
            <Text
              className="px-5 pt-3 text-[13px] leading-[18px]"
              style={{ color: colors.destructive }}
            >
              {listError}
            </Text>
          ) : null}

          <ScrollView
            className="mt-4 flex-1"
            style={{ flex: 1, minHeight: 0 }}
            contentContainerStyle={{ paddingBottom: 28 }}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void loadList("refresh")}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
          >
            {listLoading ? (
              <View className="items-center gap-3 pt-16">
                <Loader
                  variant="spinner"
                  size={36}
                  color={colors.primary}
                  label="Carregando conversas"
                />
                <Text className="text-sm text-muted">
                  Carregando conversas…
                </Text>
              </View>
            ) : listError && people.length === 0 && summaries.length === 0 ? (
              <View className="gap-3 px-5 pt-6">
                <EmptyState
                  icon="forum"
                  title={
                    listError.includes("migration")
                      ? "Chat ainda não ativado"
                      : "Não deu para carregar as conversas"
                  }
                  description={listError}
                />
                <Button
                  size="lg"
                  className="w-full"
                  onPress={() => void loadList("initial")}
                >
                  Tentar de novo
                </Button>
              </View>
            ) : (
              <>
                {entries.map((entry) => (
                  <ConversationListRow
                    key={entry.key}
                    entry={entry}
                    myId={myId}
                    onPress={() =>
                      void openConversation(entry.target, entry.summary)
                    }
                  />
                ))}
                {people.length === 0 ? (
                  <Text className="px-8 pt-6 text-center text-sm leading-5 text-muted">
                    Nenhuma outra profissional ativa por aqui ainda. A
                    conversa da equipe já está aberta acima.
                  </Text>
                ) : null}
              </>
            )}
          </ScrollView>
        </>
      ) : (
        <KeyboardAvoidingView
          className="flex-1"
          style={{ flex: 1, backgroundColor: wa.bg }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          {/* Cabeçalho compacto da conversa: voltar para a lista. */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 8,
              paddingVertical: 8,
              backgroundColor: wa.header,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Voltar para a lista de conversas"
              onPress={backToList}
              android_ripple={{ color: "transparent" }}
              style={{
                height: 40,
                width: 40,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 20,
              }}
            >
              <MaterialSymbol name="arrow_back" size={24} color={wa.text} />
            </Pressable>
            {selected.kind === "equipe" ? (
              <View
                style={{
                  height: 40,
                  width: 40,
                  borderRadius: 20,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors.primarySoft,
                }}
              >
                <MaterialSymbol
                  name="groups_2"
                  size={22}
                  color={colors.primary}
                  filled
                />
              </View>
            ) : (
              <ProfileAvatar
                name={selected.person.display_name}
                avatarPath={selected.person.avatar_path}
                size={40}
              />
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 17,
                  fontWeight: "600",
                  color: wa.text,
                }}
              >
                {selectedLabel}
              </Text>
              <Text
                numberOfLines={1}
                style={{ fontSize: 13, color: wa.muted }}
              >
                {selectedSubtitle}
              </Text>
            </View>
          </View>

          <ScrollView
            ref={scrollRef}
            className="flex-1"
            style={{ flex: 1, minHeight: 0, backgroundColor: wa.bg }}
            contentContainerStyle={{
              paddingHorizontal: 12,
              paddingVertical: 12,
            }}
            keyboardShouldPersistTaps="handled"
            onScroll={({ nativeEvent }) => {
              const { contentOffset, contentSize, layoutMeasurement } =
                nativeEvent;
              nearBottom.current =
                contentSize.height -
                  contentOffset.y -
                  layoutMeasurement.height <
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
              <View className="items-center gap-3 pt-16">
                <Loader
                  variant="spinner"
                  size={36}
                  color={colors.primary}
                  label="Abrindo a conversa"
                />
                <Text style={{ fontSize: 14, color: wa.muted }}>
                  Abrindo a conversa…
                </Text>
              </View>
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
                  onPress={() =>
                    void openConversation(selected, selectedSummary)
                  }
                >
                  Tentar de novo
                </Button>
              </View>
            ) : messages.length === 0 ? (
              <EmptyState
                icon="chat_bubble"
                title={
                  selected.kind === "equipe"
                    ? "Nenhuma mensagem ainda"
                    : `Conversa com ${firstName(selectedLabel)}`
                }
                description={
                  selected.kind === "equipe"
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
                  {messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const day = dayKeyOf(new Date(message.created_at));
                    const previousDay = previous
                      ? dayKeyOf(new Date(previous.created_at))
                      : null;
                    const newDay = day !== previousDay;
                    const firstInRun =
                      newDay ||
                      !previous ||
                      previous.sender_id !== message.sender_id;
                    return (
                      <Fragment key={message.id}>
                        {newDay ? <DateSeparator day={day} /> : null}
                        <ChatMessageRow
                          message={message}
                          mine={message.sender_id === myId}
                          myId={myId}
                          showSenderName={
                            selected.kind === "equipe" &&
                            message.sender_id !== myId &&
                            firstInRun
                          }
                          firstInRun={firstInRun}
                          marginTop={index === 0 || newDay ? 0 : firstInRun ? 10 : 2}
                          participantsReadAt={participantsReadAt}
                          highlighted={highlightedId === message.id}
                          onLayoutY={(y) => rowY.current.set(message.id, y)}
                          onCopy={() => void copyMessage(message)}
                          onReply={() => startReply(message)}
                          onDelete={() => void deleteMessage(message)}
                          onQuotePress={goToQuoted}
                          onPhotoPress={setViewingPhoto}
                        />
                      </Fragment>
                    );
                  })}
                </View>
              </>
            )}
          </ScrollView>

          <View
            className="px-4 pb-3 pt-1"
            style={{
              flexGrow: 0,
              flexShrink: 0,
              backgroundColor: wa.bg,
            }}
          >
            {replyingTo ? (
              <View
                className="mb-2 flex-row items-center gap-2 rounded-2xl py-2 pl-3 pr-1.5"
                style={{
                  borderLeftWidth: 4,
                  borderLeftColor: wa.green,
                  backgroundColor: wa.other,
                }}
              >
                <MaterialSymbol name="reply" size={18} color={wa.green} />
                <View className="min-w-0 flex-1">
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color:
                        replyingTo.sender_id === myId
                          ? wa.green
                          : nameColor(replyingTo.sender_id, scheme),
                    }}
                  >
                    Respondendo a{" "}
                    {replyingTo.sender_id === myId
                      ? "você"
                      : firstName(replyingTo.senderName)}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ fontSize: 13, color: wa.muted }}
                  >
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
                  <MaterialSymbol name="close" size={18} color={wa.muted} />
                </Pressable>
              </View>
            ) : null}
            <PromptInput
              value={draft}
              onValueChange={setDraft}
              onSubmit={(text) => void onSend(text)}
              placeholder={
                selected.kind === "equipe"
                  ? "Mensagem para a equipe…"
                  : `Mensagem para ${firstName(selectedLabel)}…`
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
      )}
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

type TickState = "none" | "done" | "delivered" | "read";

/**
 * Ticks da minha mensagem: sem nenhum outro participante, só enviada
 * (done); com participantes, entregue (done_all cinza — o padrão do
 * WhatsApp) e azul só quando todos os outros leram até ela.
 */
function tickState(
  participantsReadAt: Record<string, string | null>,
  myId: string | undefined,
  createdAt: string,
): TickState {
  if (!myId) return "none";
  const others = Object.keys(participantsReadAt).filter((id) => id !== myId);
  if (others.length === 0) return "done";
  return isReadByAllOthers(participantsReadAt, myId, createdAt)
    ? "read"
    : "delivered";
}

function Ticks({
  state,
  mutedColor,
  size = 16,
}: {
  state: TickState;
  mutedColor: string;
  size?: number;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  if (state === "none") return null;
  return (
    <MaterialSymbol
      name={state === "done" ? "done" : "done_all"}
      size={size}
      color={state === "read" ? WA[scheme].tickBlue : mutedColor}
    />
  );
}

/** Dias entre duas chaves de dia (b - a), sem fuso envolvido. */
function daysBetween(a: DayKey, b: DayKey): number {
  const toUtc = (day: DayKey) => {
    const [year, month, dayOfMonth] = day.split("-").map(Number);
    return Date.UTC(year, month - 1, dayOfMonth);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86400000);
}

/** Horário da lista, como no WhatsApp: hoje HH:mm, ontem, dia da semana, data. */
function listTimeLabel(createdAt: string): string {
  const day = dayKeyOf(new Date(createdAt));
  const diff = daysBetween(day, todayKey());
  if (diff <= 0) return formatTime(createdAt);
  if (diff === 1) return "Ontem";
  if (diff <= 6) return `${formatWeekdayShort(day)}.`;
  return formatDayFull(day);
}

/** Rótulo do separador de data dentro da conversa. */
function dateSeparatorLabel(day: DayKey): string {
  const diff = daysBetween(day, todayKey());
  if (diff <= 0) return "Hoje";
  if (diff === 1) return "Ontem";
  if (diff <= 6) {
    const weekday = formatWeekdayLong(day);
    return weekday.charAt(0).toUpperCase() + weekday.slice(1);
  }
  return formatDayFull(day);
}

interface Preview {
  icon: MaterialSymbolName | null;
  prefix: string;
  text: string;
  italic: boolean;
  ticks: TickState;
}

/** Prévia da última mensagem na lista, no padrão do WhatsApp. */
function previewOf(entry: ListEntry, myId: string | undefined): Preview {
  const last = entry.summary?.lastMessage;
  if (!last) {
    return {
      icon: null,
      prefix: "",
      text: "Toque para conversar",
      italic: false,
      ticks: "none",
    };
  }
  const mine = last.sender_id === myId;
  const prefix =
    entry.target.kind === "equipe" && !mine
      ? `${firstName(last.senderName)}: `
      : "";
  const ticks = mine
    ? tickState(entry.summary?.participantsReadAt ?? {}, myId, last.created_at)
    : "none";
  if (last.deleted_at) {
    return { icon: "block", prefix, text: "Mensagem apagada", italic: true, ticks };
  }
  const card = bookingCardFromMessage(last);
  if (card) {
    const day = dayKeyOf(new Date(card.startsAt));
    return {
      icon: "event_available",
      prefix,
      text:
        `Reserva: ${card.roomName} · ${formatWeekdayShort(day)} ` +
        `${formatDayMonth(day)} ${formatTimeRange(card.startsAt, card.endsAt)}`,
      italic: false,
      ticks,
    };
  }
  if (last.attachment_path) {
    return {
      icon: "photo_camera",
      prefix,
      text: last.body ? `Foto · ${last.body}` : "Foto",
      italic: false,
      ticks,
    };
  }
  return {
    icon: null,
    prefix,
    text: last.body ?? "Mensagem",
    italic: false,
    ticks,
  };
}

/** Linha da lista de conversas: avatar, nome, prévia, horário e não lidas. */
function ConversationListRow({
  entry,
  myId,
  onPress,
}: {
  entry: ListEntry;
  myId: string | undefined;
  onPress: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const wa = WA[scheme];
  const unread = entry.summary?.unreadCount ?? 0;
  const last = entry.summary?.lastMessage;
  const preview = previewOf(entry, myId);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        `${entry.title}. ${preview.prefix}${preview.text}` +
        (unread > 0
          ? `. ${unread} ${unread === 1 ? "mensagem não lida" : "mensagens não lidas"}`
          : "")
      }
      onPress={onPress}
      android_ripple={{ color: "transparent" }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 20,
        paddingVertical: 12,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {entry.target.kind === "equipe" ? (
        <View
          style={{
            height: 52,
            width: 52,
            borderRadius: 26,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primarySoft,
          }}
        >
          <MaterialSymbol
            name="groups_2"
            size={28}
            color={colors.primary}
            filled
          />
        </View>
      ) : (
        <ProfileAvatar
          name={entry.title}
          avatarPath={entry.person?.avatar_path}
          size={52}
        />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              fontSize: 17,
              fontWeight: unread > 0 ? "700" : "600",
              color: colors.foreground,
            }}
          >
            {entry.title}
          </Text>
          {last ? (
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: unread > 0 ? "700" : "400",
                color: unread > 0 ? wa.green : colors.muted,
                fontVariant: ["tabular-nums"],
              }}
            >
              {listTimeLabel(last.created_at)}
            </Text>
          ) : null}
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            marginTop: 3,
          }}
        >
          <Ticks state={preview.ticks} mutedColor={colors.muted} />
          {preview.prefix ? (
            <Text
              numberOfLines={1}
              style={{
                fontSize: 14.5,
                color: unread > 0 ? colors.foreground : colors.muted,
              }}
            >
              {preview.prefix}
            </Text>
          ) : null}
          {preview.icon ? (
            <MaterialSymbol
              name={preview.icon}
              size={16}
              color={colors.muted}
            />
          ) : null}
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              fontSize: 14.5,
              fontWeight: unread > 0 ? "600" : "400",
              fontStyle: preview.italic ? "italic" : "normal",
              color: unread > 0 ? colors.foreground : colors.muted,
            }}
          >
            {preview.text}
          </Text>
          {unread > 0 ? (
            <View
              style={{
                minWidth: 22,
                height: 22,
                paddingHorizontal: 6,
                marginLeft: 4,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 11,
                backgroundColor: wa.green,
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "700",
                  color: "#FFFFFF",
                }}
              >
                {unread > 99 ? "99+" : unread}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {/* Divisória recuada depois do avatar, como no WhatsApp. */}
      <View
        style={{
          position: "absolute",
          left: 84,
          right: 0,
          bottom: 0,
          height: 1,
          backgroundColor: colors.border,
        }}
      />
    </Pressable>
  );
}

/** Pílula central de data entre dias diferentes na conversa. */
function DateSeparator({ day }: { day: DayKey }) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const wa = WA[scheme];
  return (
    <View
      style={{
        alignSelf: "center",
        marginVertical: 12,
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 8,
        backgroundColor: wa.datePill,
        shadowColor: "#000000",
        shadowOpacity: 0.08,
        shadowRadius: 1,
        shadowOffset: { width: 0, height: 1 },
        elevation: 1,
      }}
    >
      <Text
        style={{
          fontSize: 12.5,
          fontWeight: "500",
          color: wa.muted,
        }}
      >
        {dateSeparatorLabel(day)}
      </Text>
    </View>
  );
}

/**
 * Uma mensagem da conversa: balão estilo WhatsApp com menu flutuante
 * ao segurar (copiar/citar/deletar), arrastar para citar, citação
 * embutida, horário e ticks dentro do balão e estado apagada.
 *
 * A largura é sempre definida: o balão tem no máximo 82% da área útil
 * e card/foto têm largura em dp — nada de shrink-to-fit circular, que
 * era o que colapsava o card de reserva letra a letra.
 */
function ChatMessageRow({
  message,
  mine,
  myId,
  showSenderName,
  firstInRun,
  marginTop,
  participantsReadAt,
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
  myId: string | undefined;
  showSenderName: boolean;
  firstInRun: boolean;
  marginTop: number;
  participantsReadAt: Record<string, string | null>;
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
  const wa = WA[scheme];
  const { width: windowWidth } = useWindowDimensions();
  const [menuOpen, setMenuOpen] = useState(false);
  const anchorRef = useRef<ViewInstance>(null);
  const deleted = Boolean(message.deleted_at);
  const quoted = message.quoted;
  const bookingCard = deleted ? null : bookingCardFromMessage(message);
  const hasPhoto = !deleted && Boolean(message.attachment_path);
  const photoOnly = hasPhoto && !message.body && !quoted && !showSenderName;

  // Área útil da conversa: tela menos o respiro lateral (12 + 12).
  const maxBubbleWidth = Math.floor((windowWidth - 24) * 0.82);
  const cardBubbleWidth = Math.min(320, maxBubbleWidth);
  const photoWidth = Math.min(280, maxBubbleWidth - 8);
  const fixedBubbleWidth = bookingCard
    ? cardBubbleWidth
    : hasPhoto
      ? photoWidth + 8
      : undefined;

  const ticks = mine
    ? tickState(participantsReadAt, myId, message.created_at)
    : "none";
  const meta = (
    <>
      <Text
        style={{
          fontSize: 11,
          color: photoOnly ? "#FFFFFF" : wa.muted,
          fontVariant: ["tabular-nums"],
        }}
      >
        {formatTime(message.created_at)}
      </Text>
      <Ticks
        state={ticks}
        mutedColor={photoOnly ? "#FFFFFF" : wa.muted}
        size={15}
      />
    </>
  );

  // Arrastar para citar, como no message-bubble do beUI: em direção ao
  // meio da tela, com seta aparecendo; soltar depois do limiar cita.
  const direction = mine ? -1 : 1;
  const drag = useSharedValue(0);
  const armed = useSharedValue(0);
  const reply = () => onReply();
  const swipe = Gesture.Pan()
    .enabled(!deleted)
    .activeOffsetX(direction > 0 ? [-999, 12] : [-12, 999])
    .failOffsetY([-10, 10])
    .onUpdate((event) => {
      const pull = Math.max(0, event.translationX * direction);
      const travel = pull < 56 ? pull : 56 + (pull - 56) * 0.25;
      drag.value = travel * direction;
      armed.value = pull >= 56 ? 1 : 0;
    })
    .onEnd(() => {
      if (armed.value === 1) scheduleOnRN(reply);
      armed.value = 0;
      drag.value = withSpring(0, { stiffness: 420, damping: 36, mass: 0.7 });
    });
  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: drag.value }],
  }));
  const arrowStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.abs(drag.value) / 56),
  }));

  return (
    <View
      onLayout={({ nativeEvent }) => onLayoutY(nativeEvent.layout.y)}
      style={{
        marginTop,
        marginHorizontal: -12,
        paddingHorizontal: 12,
        paddingVertical: 0,
        backgroundColor: highlighted ? wa.highlight : "transparent",
      }}
    >
      <Menu open={menuOpen} onOpenChange={setMenuOpen} anchorRef={anchorRef}>
        <View
          ref={anchorRef}
          collapsable={false}
          style={{
            alignSelf: mine ? "flex-end" : "flex-start",
            width: fixedBubbleWidth,
            maxWidth: maxBubbleWidth,
          }}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: "50%",
                marginTop: -16,
                height: 32,
                width: 32,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: wa.other,
                shadowColor: "#000000",
                shadowOpacity: 0.12,
                shadowRadius: 2,
                shadowOffset: { width: 0, height: 1 },
                elevation: 2,
              },
              mine ? { left: -40 } : { right: -40 },
              arrowStyle,
            ]}
          >
            <MaterialSymbol name="reply" size={18} color={wa.muted} />
          </Animated.View>
          <GestureDetector gesture={swipe}>
            <Animated.View style={dragStyle}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  deleted
                    ? "Mensagem apagada"
                    : bookingCard
                      ? bookingCardText(bookingCard)
                      : hasPhoto
                        ? `Foto de ${message.senderName}${message.body ? `: ${message.body}` : ""}`
                        : `Mensagem de ${message.senderName}: ${message.body ?? ""}`
                }
                accessibilityHint={
                  deleted
                    ? undefined
                    : "Segure para copiar, citar ou deletar"
                }
                accessibilityActions={
                  deleted
                    ? undefined
                    : [{ name: "reply", label: "Citar" }]
                }
                onAccessibilityAction={(event) => {
                  if (event.nativeEvent.actionName === "reply") onReply();
                }}
                onLongPress={deleted ? undefined : () => setMenuOpen(true)}
                style={{
                  alignSelf: mine ? "flex-end" : "flex-start",
                  width: fixedBubbleWidth ? "100%" : undefined,
                  maxWidth: maxBubbleWidth,
                  minWidth: 76,
                  backgroundColor: mine ? wa.mine : wa.other,
                  borderRadius: 8,
                  // Cantinho do primeiro balão da sequência, no lado
                  // de quem enviou, como a "caudinha" do WhatsApp.
                  borderTopRightRadius: mine && firstInRun ? 2 : 8,
                  borderTopLeftRadius: !mine && firstInRun ? 2 : 8,
                  paddingHorizontal: bookingCard ? 6 : hasPhoto ? 4 : 10,
                  paddingVertical: bookingCard || hasPhoto ? 6 : 7,
                  opacity: deleted ? 0.85 : 1,
                  shadowColor: "#000000",
                  shadowOpacity: 0.08,
                  shadowRadius: 1,
                  shadowOffset: { width: 0, height: 1 },
                  elevation: 1,
                }}
              >
                {showSenderName ? (
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 13,
                      fontWeight: "700",
                      marginBottom: 2,
                      marginHorizontal: hasPhoto || bookingCard ? 4 : 0,
                      color: nameColor(message.sender_id, scheme),
                    }}
                  >
                    {message.senderName}
                  </Text>
                ) : null}
                {quoted ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Citação de ${quoted.senderName}. Toque para ir à mensagem original`}
                    onPress={() => onQuotePress(quoted.id)}
                    onLongPress={
                      deleted ? undefined : () => setMenuOpen(true)
                    }
                    style={{
                      borderLeftWidth: 4,
                      borderLeftColor: nameColor(quoted.sender_id, scheme),
                      backgroundColor: mine ? wa.quoteMine : wa.quoteOther,
                      borderRadius: 6,
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      marginBottom: 6,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 12.5,
                        fontWeight: "700",
                        color: nameColor(quoted.sender_id, scheme),
                      }}
                    >
                      {quoted.sender_id === myId
                        ? "Você"
                        : quoted.senderName}
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={{
                        fontSize: 13,
                        lineHeight: 18,
                        fontStyle: quoted.deleted_at ? "italic" : "normal",
                        color: wa.muted,
                      }}
                    >
                      {quoted.deleted_at
                        ? "Mensagem apagada"
                        : (quoted.body ?? (quoted.hasPhoto ? "Foto" : ""))}
                    </Text>
                  </Pressable>
                ) : null}
                {deleted ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <MaterialSymbol name="block" size={16} color={wa.muted} />
                    <Text
                      style={{
                        fontSize: 15,
                        fontStyle: "italic",
                        color: wa.muted,
                      }}
                    >
                      Mensagem apagada
                    </Text>
                  </View>
                ) : (
                  <>
                    {hasPhoto && message.attachment_path ? (
                      <ChatPhoto
                        path={message.attachment_path}
                        width={photoWidth}
                        attachmentWidth={message.attachment_width}
                        attachmentHeight={message.attachment_height}
                        withCaption={Boolean(message.body)}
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
                        <BookingCardView
                          card={bookingCard}
                          mine={mine}
                          width={cardBubbleWidth - 12}
                        />
                      </Pressable>
                    ) : null}
                    {message.body ? (
                      <Text
                        style={{
                          fontSize: 15.5,
                          lineHeight: 21,
                          color: wa.text,
                          marginHorizontal: hasPhoto ? 4 : 0,
                          marginTop: hasPhoto ? 6 : 0,
                        }}
                      >
                        {message.body}
                      </Text>
                    ) : null}
                  </>
                )}
                {photoOnly ? (
                  <View
                    style={{
                      position: "absolute",
                      right: 10,
                      bottom: 10,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 3,
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 10,
                      backgroundColor: "rgba(0,0,0,0.45)",
                    }}
                  >
                    {meta}
                  </View>
                ) : (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      alignSelf: "flex-end",
                      gap: 3,
                      marginTop: 3,
                      marginHorizontal: bookingCard || hasPhoto ? 4 : 0,
                    }}
                  >
                    {meta}
                  </View>
                )}
              </Pressable>
            </Animated.View>
          </GestureDetector>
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
              <MaterialSymbol name="reply" size={18} color={colors.muted} />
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
    </View>
  );
}

/**
 * Card de agendamento: nome da profissional, sala, modalidade, dia e
 * horário. Na bolha ele tem largura definida em dp (width) e ocupa o
 * balão inteiro; no modal de confirmação, 100% da largura do modal.
 * Sem largura definida ele colapsava e quebrava o texto letra a letra.
 */
function BookingCardView({
  card,
  mine,
  confirm = false,
  width,
}: {
  card: ChatBookingCard;
  mine: boolean;
  confirm?: boolean;
  width?: number;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const wa = WA[scheme];
  const day = formatDayLong(dayKeyOf(new Date(card.startsAt)));
  const time = formatTimeRange(card.startsAt, card.endsAt);
  const foreground = confirm ? colors.foreground : wa.text;
  const muted = confirm ? colors.muted : wa.muted;
  const accent = colors.primary;
  return (
    <View
      style={{
        width: width ?? "100%",
        maxWidth: "100%",
        borderRadius: 12,
        borderWidth: confirm ? 1 : 0,
        borderColor: colors.border,
        backgroundColor: confirm
          ? colors.primarySoft
          : mine
            ? wa.cardMine
            : wa.cardOther,
        paddingHorizontal: 12,
        paddingVertical: 12,
        gap: 8,
      }}
    >
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
      >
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
                ? wa.cardIconMine
                : wa.cardIconOther,
          }}
        >
          <MaterialSymbol name="event_available" size={21} color={accent} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 11,
              fontWeight: "700",
              letterSpacing: 0.5,
              color: accent,
            }}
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
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
    >
      <MaterialSymbol name={icon} size={17} color={iconColor} />
      <Text
        numberOfLines={2}
        style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 18, color }}
      >
        {text}
      </Text>
    </View>
  );
}

/**
 * Foto da mensagem: URL assinada do bucket privado, largura definida
 * em dp e proporção real (limitada para não esticar a bolha), toque
 * amplia e segurar abre o mesmo menu da mensagem.
 */
function ChatPhoto({
  path,
  width,
  attachmentWidth,
  attachmentHeight,
  withCaption,
  onPress,
  onLongPress,
}: {
  path: string;
  width: number;
  attachmentWidth: number | null;
  attachmentHeight: number | null;
  withCaption: boolean;
  onPress: (url: string) => void;
  onLongPress: () => void;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const wa = WA[scheme];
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
    attachmentWidth && attachmentHeight
      ? Math.min(1.6, Math.max(0.6, attachmentWidth / attachmentHeight))
      : 4 / 3;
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
        width,
        aspectRatio: ratio,
        borderRadius: 8,
        overflow: "hidden",
        backgroundColor: wa.quoteOther,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: withCaption ? 2 : 0,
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

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
