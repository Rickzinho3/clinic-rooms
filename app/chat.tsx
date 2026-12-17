import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { Image as ExpoImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
// expo-document-picker / expo-file-system / expo-sharing entram só
// sob demanda (import dinâmico em pickFile/openOrDownloadFile): módulo
// nativo novo não pode derrubar a tela do chat ao montar no Expo Go.
import {
  Redirect,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BackHandler,
  FlatList,
  Image,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  type TextInputInstance,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  SlideInLeft,
  SlideInRight,
  SlideOutRight,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

import { BootScreen } from "../src/components/BootScreen";
import {
  BottomSheet,
  BottomSheetFlatList,
  BottomSheetHeader,
  BottomSheetScrollView,
} from "../src/components/bottom-sheet";
import { Button } from "../src/components/button";
import { ChatComposer } from "../src/components/chat-composer";
import { EmptyState } from "../src/components/EmptyState";
import { GradientName } from "../src/components/GradientName";
import { Loader } from "../src/components/loader";
import {
  MaterialSymbol,
  type MaterialSymbolName,
} from "../src/components/MaterialSymbol";
import { Menu, MenuContent, MenuItem } from "../src/components/menu";
import { ProfileAvatar } from "../src/components/ProfileAvatar";
import { toast } from "../src/components/toast";
import { useReducedMotionPreference } from "../src/hooks/use-reduced-motion";
import { useAuth } from "../src/lib/auth";
import {
  CHAT_FILE_BLOCKED_EXTENSIONS,
  CHAT_FILE_MAX_BYTES,
  CHAT_PHOTO_MAX_BYTES,
  chatFileExtension,
  bookingCardFromMessage,
  createChatTypingChannel,
  bookingCardText,
  clearChatConversation,
  deleteChatMessage,
  ensureDirectChat,
  ensureTeamChat,
  fetchChatConversationList,
  fetchChatMessage,
  fetchChatMessages,
  fetchChatParticipantsReadAt,
  fetchChatPeople,
  fetchChatPerson,
  fetchGroupProfile,
  fetchMyChatClearedAt,
  fetchMyNextBooking,
  isReadByAllOthers,
  markChatRead,
  quotedFromMessage,
  removeChatFile,
  removeChatPhoto,
  sendChatBookingCard,
  sendChatMessage,
  peekSignedChatPhotoUrl,
  signedChatFileUrl,
  signedChatPhotoUrl,
  subscribeChatList,
  subscribeChatMessages,
  subscribeChatParticipantsRead,
  uploadChatFile,
  traduzErroChat,
  uploadChatPhoto,
  type ChatBookingCard,
  type ChatConversationSummary,
  type ChatMessageDetailed,
  type ChatPerson,
  type ChatTypingChannel,
  type ChatTypingSignal,
  type GroupProfile,
} from "../src/lib/chat";
import {
  clearChatConversationCache,
  loadChatConversationCache,
  loadChatListCache,
  saveChatConversationCache,
  saveChatListCache,
} from "../src/lib/chat-cache";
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
import { setActiveChatConversation } from "../src/lib/push-notifications";
import { useAppTheme } from "../src/lib/theme-provider";
import { roleLabel } from "../src/lib/types";

/**
 * Chat estilo WhatsApp (0.24.0, realtime 0.25.0): abre na lista de
 * conversas (equipe +
 * diretas, última mensagem, horário e bolha de não lidas) e a conversa
 * aberta tem balões, ticks de leitura, separadores de data e fundo no
 * padrão do WhatsApp. O cabeçalho da lista é o do redesign do Henrique
 * (título grande centralizado + Voltar em pílula, 0.23.0) — o chat muda
 * por cima dele. Segurar numa mensagem abre o menu flutuante do beUI
 * (copiar, citar e, nas próprias, deletar); arrastar a bolha também
 * cita. Apagar é soft delete: vira "Mensagem apagada" para todas, ao
 * vivo. Botão + do prompt-input: foto da galeria, tirar foto e minha
 * próxima reserva (card de confirmação + card no chat). Na 0.25.0:
 * leitura ao vivo (tick azul via chat_participants no Realtime, com a
 * migration 20261214214500), bolha de "digitando" com Loader dots por
 * Broadcast (sem texto no cabeçalho), entrada suave das mensagens
 * novas e envio otimista — a bolha aparece na hora com relógio e é
 * reconciliada com o servidor/eco sem duplicar. Push com o app
 * fechado continua futuro — nada aqui promete isso. Na 0.27.0 a
 * lista e as mensagens recentes ficam em cache local por conta
 * (src/lib/chat-cache.ts): abrir renderiza do aparelho na hora e o
 * servidor funde em segundo plano, sem tela de carregando; pílula
 * de não lidas, caudinha nos balões e transição de página
 * lista ↔ conversa entram junto.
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
    greenText: "#008069",
    tickBlue: "#53BDEB",
    unreadPill: "#FFFFFF",
    pattern: "rgba(17,27,33,0.05)",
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
    greenText: "#25D366",
    tickBlue: "#53BDEB",
    unreadPill: "#182229",
    pattern: "rgba(233,237,239,0.045)",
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

/** Folga fixa entre a base do input e o topo do teclado. */
const KEYBOARD_GAP = 8;

interface PendingFile {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}
interface GalleryPhoto {
  id: string;
  uri: string;
  filename: string;
  width: number;
  height: number;
}
/**
 * Cache da galeria do clip (1.15.5): a primeira página fica em
 * memória e persistida (só metadados: id/uri/nome/dimensões), pra
 * folha abrir já com as fotos no lugar depois de sair do app, em
 * vez de esperar a leitura do MediaStore do zero. A atualização
 * roda por trás e troca a lista se algo mudou; sem permissão o
 * cache é apagado e nada é mostrado.
 */
const GALLERY_CACHE_KEY = "superar:galeria-clip:v1";
/** Última altura do teclado, persistida: a folha atrás dele já nasce
 * no tamanho certo na primeira abertura, sem o padrão de 340. */
const KEYBOARD_HEIGHT_KEY = "superar:teclado-altura:v1";
const GALLERY_PAGE_SIZE = 40;
const GALLERY_FRESH_MS = 60_000;
let galleryMemoryCache: GalleryPhoto[] = [];
let galleryLoadedAt = 0;

interface PendingPhoto {
  uri: string;
  mimeType: string;
  size?: number;
  width: number;
  height: number;
}
type Target = { kind: "equipe" } | { kind: "direta"; person: ChatPerson };

/** Envio otimista em andamento/falho, guardado fora do estado da tela. */
interface PendingSend {
  clientId: string;
  conversationId: string;
  text: string;
  quoting: ChatMessageDetailed | null;
  photo: PendingPhoto | null;
  file: PendingFile | null;
  /** Bolha local (clientId estável) para reexibir ao reabrir a conversa. */
  message: ChatMessageDetailed;
  uploadedPath: string | null;
  /** Preenchido pelo retorno do insert ou pelo eco do Realtime. */
  serverId: string | null;
  inFlight: boolean;
}

interface TypingUser {
  name: string;
  expiresAt: number;
}

/**
 * Fusão sem trocar identidade (1.16.0): mensagem recarregada igual à
 * que já está na tela mantém o objeto antigo — com o memo das bolhas,
 * reabrir/reconectar não redesenha a conversa inteira à toa.
 */
function reuseIfSame(
  existing: ChatMessageDetailed | undefined,
  incoming: ChatMessageDetailed,
): ChatMessageDetailed {
  if (!existing || existing.deliveryState) return incoming;
  const same =
    existing.id === incoming.id &&
    existing.body === incoming.body &&
    existing.deleted_at === incoming.deleted_at &&
    existing.attachment_path === incoming.attachment_path &&
    existing.file_name === incoming.file_name &&
    existing.file_size === incoming.file_size &&
    existing.reply_to_id === incoming.reply_to_id &&
    existing.senderName === incoming.senderName &&
    existing.senderRole === incoming.senderRole &&
    (existing.quoted?.id ?? null) === (incoming.quoted?.id ?? null) &&
    (existing.quoted?.deleted_at ?? null) ===
      (incoming.quoted?.deleted_at ?? null) &&
    JSON.stringify(existing.payload ?? {}) ===
      JSON.stringify(incoming.payload ?? {});
  if (!same) return incoming;
  // Identidade preservada de verdade quando nada precisa completar.
  if (
    (existing.clientId || !incoming.clientId) &&
    (existing.senderAvatarPath || !incoming.senderAvatarPath) &&
    (existing.quoted || !incoming.quoted)
  ) {
    return existing;
  }
  return {
    ...existing,
    clientId: existing.clientId ?? incoming.clientId,
    senderAvatarPath:
      existing.senderAvatarPath ?? incoming.senderAvatarPath,
    quoted: existing.quoted ?? incoming.quoted,
  };
}

/** Ordenação estável da conversa: horário do servidor, desempate por id. */
function sortMessages(
  list: ChatMessageDetailed[],
): ChatMessageDetailed[] {
  return [...list].sort(
    (a, b) =>
      a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  );
}

/**
 * Casa o eco do Realtime (ou uma linha recarregada) com a bolha
 * otimista que ainda espera o servidor: mesma autora/conversa/corpo/
 * citação/anexo, perto no tempo, a mais antiga primeiro. Sem isso, o
 * eco chegando antes do retorno do insert duplicaria a mensagem.
 */
function findOptimisticMatch(
  current: ChatMessageDetailed[],
  incoming: {
    conversation_id: string;
    sender_id: string;
    body: string | null;
    reply_to_id?: string | null;
    attachment_path?: string | null;
    created_at: string;
  },
): ChatMessageDetailed | undefined {
  return current.find(
    (m) =>
      m.clientId &&
      m.deliveryState &&
      m.conversation_id === incoming.conversation_id &&
      m.sender_id === incoming.sender_id &&
      (m.body ?? null) === (incoming.body ?? null) &&
      (m.reply_to_id ?? null) === (incoming.reply_to_id ?? null) &&
      (incoming.attachment_path
        ? m.attachment_path === incoming.attachment_path ||
          Boolean(m.localPhotoUri)
        : !m.attachment_path && !m.localPhotoUri) &&
      Math.abs(
        new Date(incoming.created_at).getTime() -
          new Date(m.created_at).getTime(),
      ) <
        5 * 60_000,
  );
}

/**
 * Pílula "Mensagem não lida: N" (foto de referência): conta as dos
 * outros, não apagadas, depois do meu last_read_at ao abrir, e marca
 * antes de qual mensagem ela entra. countHint é o unreadCount do
 * resumo da lista (pode passar da janela carregada).
 */
function computeUnreadDivider(
  messages: ChatMessageDetailed[],
  countHint: number,
  myReadAt: string | null,
  myId: string | undefined,
): { count: number; beforeId: string | null } | null {
  if (!myId) return null;
  const unread = messages.filter(
    (m) =>
      m.sender_id !== myId &&
      !m.deleted_at &&
      (!myReadAt || m.created_at > myReadAt),
  );
  const count = Math.max(countHint, unread.length);
  if (count <= 0) return null;
  return { count, beforeId: unread[0]?.id ?? null };
}

interface ListEntry {
  key: string;
  target: Target;
  title: string;
  person: ChatPerson | null;
  summary: ChatConversationSummary | null;
}

export default function Chat() {
  const router = useRouter();
  // Chegada pelo botão Mensagem do perfil do desenvolvedor (1.9.0):
  // abre direto a conversa com a pessoa, sem passar pela lista.
  const { personId: personIdParam } = useLocalSearchParams<{
    personId?: string;
  }>();
  const { loading, session, profile } = useAuth();
  const { colors, scheme } = useAppTheme();
  const wa = WA[scheme];

  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [summaries, setSummaries] = useState<ChatConversationSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  // Cache local (0.27.0): offline mostrando o que está no aparelho,
  // pílula de não lidas congelada na abertura e direção da transição
  // de página lista ↔ conversa.
  const [listOffline, setListOffline] = useState(false);
  const [chatOffline, setChatOffline] = useState(false);
  const [unreadDivider, setUnreadDivider] = useState<{
    count: number;
    beforeId: string | null;
  } | null>(null);
  const [pageDirection, setPageDirection] = useState<
    "none" | "forward" | "back"
  >("none");
  // null = lista de conversas; preenchido = conversa aberta.
  const [selected, setSelected] = useState<Target | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageDetailed[]>([]);
  const [participantsReadAt, setParticipantsReadAt] = useState<
    Record<string, string | null>
  >({});
  const [loadingChat, setLoadingChat] = useState(false);
  // Quem está digitando, por conversa (Broadcast, expira sozinho).
  const [typingByConversation, setTypingByConversation] = useState<
    Record<string, Record<string, TypingUser>>
  >({});
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatMessageDetailed>>(null);
  const promptInputRef = useRef<TextInputInstance>(null);
  const peopleById = useRef(new Map<string, ChatPerson>());
  // Corrida ao trocar de conversa rápido: só a abertura mais recente vale,
  // senão uma resposta atrasada troca as mensagens (e o destino do envio)
  // por baixo da conversa selecionada.
  const openSeq = useRef(0);
  const listSeq = useRef(0);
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
  const [pendingFile, setPendingFile] = useState<PendingFile | null>(null);
  // Legenda da tela própria de foto/documento (1.14.0): anexo não
  // aparece mais no input; selecionar abre a tela com campo embaixo.
  const [caption, setCaption] = useState("");
  // Folha de anexos do clip + teclado (1.18.0, modelo WhatsApp):
  // um espaço inferior único embaixo do composer, três estados.
  // "keyboard": a folha já está montada ATRÁS do teclado, no tamanho
  // exato dele — o teclado é janela do sistema por cima do app, então
  // ela fica invisível e sem toque. "sheet": tocar no clip só dispensa
  // o teclado e a folha é revelada pela animação do próprio sistema,
  // sem nascimento de folha nem troca de padding (era isso que dava o
  // flash e fazia o input descer). Tocar no campo/clip de novo foca e
  // o teclado cobre a folha. O espaço reservado nunca muda na troca,
  // então o input fica parado. "closed": nada reservado.
  type AttachMode = "closed" | "keyboard" | "sheet";
  const [attachMode, setAttachMode] = useState<AttachMode>("closed");
  const attachModeRef = useRef<AttachMode>("closed");
  const setAttachModeBoth = useCallback((mode: AttachMode) => {
    attachModeRef.current = mode;
    setAttachMode(mode);
  }, []);
  // Presente durante a animação de fechar: as margens da folha
  // (colada nas laterais/embaixo) só saem quando ela some de vez.
  const [attachSheetPresent, setAttachSheetPresent] = useState(false);
  // Montando atrás do teclado, a folha entra de uma vez (sem spring):
  // ela nasce coberta, animar seria competir com o teclado.
  const [attachSheetInstant, setAttachSheetInstant] = useState(false);
  const attachInstantTimerRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  // A folha foi revelada a partir do teclado: arrastar pra baixo
  // devolve o teclado por cima dela em vez de fechar tudo.
  const attachCameFromKeyboardRef = useRef(false);
  // Intenção: o teclado está descendo porque tocou no clip (revela a
  // folha). Sem isso, teclado que fecha por fora (voltar/gesto) fecha
  // tudo em vez de revelar a galeria sem querer.
  const attachRevealIntentRef = useRef(false);
  const [lastKeyboardHeight, setLastKeyboardHeight] = useState(340);
  const lastKeyboardHeightRef = useRef(340);
  // Quanto a janela encolheu sozinha com o teclado (Expo Go): a folha
  // atrás desconta isso, senão o espaço conta duas vezes. No APK
  // edge-to-edge a janela não encolhe e fica 0.
  const [keyboardShrink, setKeyboardShrink] = useState(0);
  const keyboardShrinkRef = useRef(0);
  // Teclado flutuante/dividido não ocupa a faixa inferior: a premissa
  // da folha atrás quebra, então cai pro padding de antes.
  const keyboardFloatingRef = useRef(false);
  const keyboardVisibleRef = useRef(false);
  // A grade da galeria monta um instante depois da casca atrás do
  // teclado, pra não competir com a animação dele nem com a digitação.
  const [attachGalleryReady, setAttachGalleryReady] = useState(false);
  const attachGalleryTimerRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const attachSheetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const composerHeightRef = useRef(0);
  const galleryLoadingRef = useRef(false);
  const [galleryPhotos, setGalleryPhotos] =
    useState<GalleryPhoto[]>(galleryMemoryCache);
  const [galleryCursor, setGalleryCursor] = useState<string | undefined>(
    undefined,
  );
  const [galleryHasNext, setGalleryHasNext] = useState(false);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryDenied, setGalleryDenied] = useState(false);
  const [selectingPhotoId, setSelectingPhotoId] = useState<string | null>(
    null,
  );
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  // Card de confirmação da minha próxima reserva (ação do botão +).
  const [pendingBooking, setPendingBooking] =
    useState<ChatBookingCard | null>(null);
  // Menu da conversa, perfil/participantes e limpar conversa (0.30.0).
  const [conversationMenuOpen, setConversationMenuOpen] = useState(false);
  const conversationMenuAnchor = useRef<ViewInstance>(null);
  const [profileSheet, setProfileSheet] = useState<{
    kind: "person";
    person: ChatPerson;
  } | null>(null);
  // Perfil do grupo (1.11.0): nome/foto próprios no cabeçalho e na lista.
  const [groupProfile, setGroupProfile] = useState<GroupProfile | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearingConversation, setClearingConversation] = useState(false);
  const clearedAtRef = useRef<string | null>(null);
  const [sendingBooking, setSendingBooking] = useState(false);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reducedMotion = useReducedMotionPreference();
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } =
    useWindowDimensions();
  const windowWidthRef = useRef(windowWidth);
  windowWidthRef.current = windowWidth;
  // Teclado (1.11.9): no Android, nada de screenY. Com
  // adjustResize o React Native reporta screenY como o fundo
  // do frame visivel da janela, nao como o topo do teclado;
  // misturar isso com measureInWindow reproduzia a subtracao
  // da barra de navegacao no aparelho com botoes (Bianca
  // continuou igual na 1.11.8), enquanto nos gestos o erro
  // era pequeno e passava. A altura reportada ja e a certa:
  // ime menos systemBars, ou seja, o teclado acima da barra.
  // Como o container ja reserva insets.bottom, o padding e
  // essa altura + folga, descontando so o quanto a janela ja
  // encolheu sozinha (Expo Go/adjustResize de verdade, onde
  // o encolhimento e da ordem da altura do teclado).
  // Encolhimento pequeno (mudanca de inset/barra) nao e
  // resize: ignorar, senao ele volta a descer o composer.
  // iOS mantem a sobreposicao medida, onde screenY e o topo
  // real do teclado. Sem animacao propria: padding em estado
  // comum, View comum.
  const [keyboardPadding, setKeyboardPadding] = useState(0);
  const conversationRef = useRef<ViewInstance>(null);
  const layoutHeightRef = useRef(0);
  const layoutBaselineRef = useRef(0);
  const keyboardHeightRef = useRef(0);
  const keyboardTopRef = useRef(0);
  const applyKeyboardPadding = useCallback(() => {
    const keyboardHeight = keyboardHeightRef.current;
    if (keyboardHeight <= 0) {
      setKeyboardPadding(0);
      return;
    }
    if (Platform.OS !== "ios") {
      const shrink = Math.max(
        0,
        layoutBaselineRef.current - layoutHeightRef.current,
      );
      const effectiveShrink = shrink >= keyboardHeight * 0.5 ? shrink : 0;
      setKeyboardPadding(
        Math.min(
          keyboardHeight + KEYBOARD_GAP,
          Math.max(
            KEYBOARD_GAP,
            keyboardHeight - effectiveShrink + KEYBOARD_GAP,
          ),
        ),
      );
      return;
    }
    const keyboardTop = keyboardTopRef.current;
    const view = conversationRef.current;
    if (view && keyboardTop > 0) {
      view.measureInWindow((_x, y, _width, height) => {
        if (
          keyboardHeightRef.current !== keyboardHeight ||
          keyboardTopRef.current !== keyboardTop
        ) {
          return;
        }
        const overlap = y + height - keyboardTop;
        setKeyboardPadding(
          Math.min(
            keyboardHeight + KEYBOARD_GAP,
            Math.max(KEYBOARD_GAP, overlap + KEYBOARD_GAP),
          ),
        );
      });
      return;
    }
    setKeyboardPadding(keyboardHeight + KEYBOARD_GAP);
  }, []);
  // Padding previsto no foco (1.14.1), só no caminho de reserva
  // (teclado flutuante ou legenda): com a folha atrás do teclado quem
  // reserva o espaço é ela, e o padding fica 0.
  const applyPredictedKeyboardPadding = useCallback(() => {
    if (keyboardHeightRef.current > 0) return;
    keyboardHeightRef.current = lastKeyboardHeightRef.current;
    applyKeyboardPadding();
  }, [applyKeyboardPadding]);
  const onConversationLayout = useCallback(
    (height: number) => {
      layoutHeightRef.current = height;
      const mode = attachModeRef.current;
      if (mode === "keyboard") {
        // Janela encolhendo sozinha com o teclado (Expo Go): a folha
        // atrás desconta o encolhimento pra não contar duas vezes.
        // Encolhimento pequeno (inset/barra) não é resize: ignorar.
        const shrink = Math.max(0, layoutBaselineRef.current - height);
        const effective =
          shrink >= lastKeyboardHeightRef.current * 0.5 ? shrink : 0;
        if (effective !== keyboardShrinkRef.current) {
          keyboardShrinkRef.current = effective;
          setKeyboardShrink(effective);
        }
        return;
      }
      if (keyboardHeightRef.current <= 0) {
        // Teclado fechado: referencia e a altura atual, nao o
        // maximo historico (inset que mudou nao vira resize).
        layoutBaselineRef.current = height;
        if (keyboardShrinkRef.current !== 0) {
          keyboardShrinkRef.current = 0;
          setKeyboardShrink(0);
        }
      } else {
        // Resize tardio com o teclado aberto: recalcula.
        applyKeyboardPadding();
      }
    },
    [applyKeyboardPadding],
  );
  // Altura do teclado persistida: a folha atrás dele já nasce no
  // tamanho certo na primeira abertura do app.
  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(KEYBOARD_HEIGHT_KEY)
      .then((raw) => {
        const height = raw ? Number(raw) : 0;
        if (!cancelled && height >= 180 && height <= 600) {
          lastKeyboardHeightRef.current = height;
          setLastKeyboardHeight(height);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(
      ios ? "keyboardWillShow" : "keyboardDidShow",
      (event) => {
        const height = event.endCoordinates.height;
        keyboardVisibleRef.current = true;
        attachRevealIntentRef.current = false;
        keyboardHeightRef.current = height;
        keyboardTopRef.current = event.endCoordinates.screenY;
        if (height >= 180 && height <= 600) {
          lastKeyboardHeightRef.current = height;
          setLastKeyboardHeight(height);
          void AsyncStorage.setItem(
            KEYBOARD_HEIGHT_KEY,
            String(Math.round(height)),
          ).catch(() => undefined);
        }
        // Flutuante/dividido: não ocupa a faixa inferior inteira.
        const floating =
          event.endCoordinates.width > 0 &&
          event.endCoordinates.width < windowWidthRef.current * 0.9;
        keyboardFloatingRef.current = floating;
        if (attachModeRef.current === "keyboard" && floating) {
          // A premissa da folha atrás quebrou: desmonta ela e volta
          // pro padding, com o input acima do teclado flutuante.
          setAttachModeBoth("closed");
          setAttachSheetPresent(false);
          attachCameFromKeyboardRef.current = false;
          applyKeyboardPadding();
          return;
        }
        if (attachModeRef.current === "sheet") {
          // Teclado subiu com a folha revelada (foco no campo): ele
          // cobre a folha, que continua montada atrás.
          setAttachModeBoth("keyboard");
          setKeyboardPadding(0);
          return;
        }
        if (attachModeRef.current === "keyboard") {
          // Folha atrás reserva o espaço; padding nenhum. Se a
          // altura real difere da prevista, o snap dela acompanha e
          // o input corrige uma vez, igual ao padding de antes.
          setKeyboardPadding(0);
          return;
        }
        applyKeyboardPadding();
        // Lista invertida já nasce ancorada no fim (1.16.0): abrir o
        // teclado encolhe a área e as últimas mensagens continuam
        // acima do input, sem rolagem programática competindo.
      },
    );
    const hide = Keyboard.addListener(
      ios ? "keyboardWillHide" : "keyboardDidHide",
      () => {
        keyboardVisibleRef.current = false;
        keyboardHeightRef.current = 0;
        keyboardTopRef.current = 0;
        setKeyboardPadding(0);
        if (attachRevealIntentRef.current) {
          // Desceu porque tocou no clip: a folha já está revelada.
          attachRevealIntentRef.current = false;
          return;
        }
        if (attachModeRef.current === "keyboard") {
          // Fechou por fora (voltar/gesto): fecha tudo e solta o
          // espaço, em vez de revelar a galeria sem querer. A folha
          // desce animada a partir daqui, com o input junto.
          attachCameFromKeyboardRef.current = false;
          setAttachSheetInstant(false);
          setAttachModeBoth("closed");
        }
        // Teclado baixou: tira o foco do input, pra ele nao ficar
        // "digitando" sem teclado e reabrir sozinho.
        promptInputRef.current?.blur();
      },
    );
    return () => {
      show.remove();
      hide.remove();
      keyboardHeightRef.current = 0;
      keyboardTopRef.current = 0;
      setKeyboardPadding(0);
    };
  }, [applyKeyboardPadding, setAttachModeBoth]);
  // Conversa aberta não notifica a si mesma (1.17.0): o handler de
  // push suprime banner/som desta conversa com o app em primeiro
  // plano e limpa as notificações dela já na bandeja.
  useFocusEffect(
    useCallback(() => {
      setActiveChatConversation(selected ? conversationId : null);
      return () => setActiveChatConversation(null);
    }, [conversationId, selected]),
  );

  // Espelhos em ref para os callbacks de realtime/envio, que precisam
  // do valor atual sem recriar assinaturas a cada render.
  const messagesRef = useRef<ChatMessageDetailed[]>([]);
  const conversationIdRef = useRef<string | null>(null);
  const participantsReadAtRef = useRef<Record<string, string | null>>({});
  // Sem animação de entrada nas bolhas (1.16.0): a bolha nova
  // aparecia invisível por ~240 ms e o layout animado redesenhava a
  // lista a cada envio — enviar agora é seco, igual ao WhatsApp.
  const pendingSends = useRef(new Map<string, PendingSend>());
  const clientSeq = useRef(0);
  const typingChannels = useRef(new Map<string, ChatTypingChannel>());
  const typingTimers = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );
  const lastTypingSentAt = useRef(0);
  const typingStopTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  // Cache: só grava depois da hidratação inicial, para o estado vazio
  // de abertura não apagar o que está guardado.
  const listCacheReady = useRef(false);
  const peopleRef = useRef<ChatPerson[]>([]);
  const summariesRef = useRef<ChatConversationSummary[]>([]);
  useEffect(() => {
    peopleRef.current = people;
  }, [people]);
  useEffect(() => {
    summariesRef.current = summaries;
  }, [summaries]);
  useEffect(() => {
    participantsReadAtRef.current = participantsReadAt;
  }, [participantsReadAt]);

  const myId = profile?.id ?? session?.user.id;
  const myIdRef = useRef(myId);
  const myNameRef = useRef(profile?.display_name ?? "Profissional");
  useEffect(() => {
    myIdRef.current = myId;
    myNameRef.current = profile?.display_name ?? "Profissional";
  }, [myId, profile?.display_name]);

  /** setMessages mantendo o espelho em ref sempre atual. */
  const updateMessages = useCallback(
    (
      next:
        | ChatMessageDetailed[]
        | ((current: ChatMessageDetailed[]) => ChatMessageDetailed[]),
    ) => {
      const value =
        typeof next === "function" ? next(messagesRef.current) : next;
      messagesRef.current = value;
      setMessages(value);
    },
    [],
  );

  const clearTypingUser = useCallback(
    (targetConversationId: string, userId: string) => {
      const key = `${targetConversationId}:${userId}`;
      const timer = typingTimers.current.get(key);
      if (timer) clearTimeout(timer);
      typingTimers.current.delete(key);
      setTypingByConversation((current) => {
        const users = current[targetConversationId];
        if (!users?.[userId]) return current;
        const nextUsers = { ...users };
        delete nextUsers[userId];
        const next = { ...current };
        if (Object.keys(nextUsers).length === 0) {
          delete next[targetConversationId];
        } else {
          next[targetConversationId] = nextUsers;
        }
        return next;
      });
    },
    [],
  );

  const noteTypingSignal = useCallback(
    (targetConversationId: string, signal: ChatTypingSignal) => {
      if (signal.userId === myIdRef.current) return;
      if (!signal.typing) {
        clearTypingUser(targetConversationId, signal.userId);
        return;
      }
      const key = `${targetConversationId}:${signal.userId}`;
      const existing = typingTimers.current.get(key);
      if (existing) clearTimeout(existing);
      // Expira ~4 s depois do último sinal (quem digita renova a cada ~2 s).
      typingTimers.current.set(
        key,
        setTimeout(
          () => clearTypingUser(targetConversationId, signal.userId),
          4000,
        ),
      );
      setTypingByConversation((current) => ({
        ...current,
        [targetConversationId]: {
          ...current[targetConversationId],
          [signal.userId]: {
            name: signal.name,
            expiresAt: Date.now() + 4000,
          },
        },
      }));
    },
    [clearTypingUser],
  );

  /** Emite (ou encerra) o meu "digitando" na conversa aberta. */
  const emitTyping = useCallback(
    (typing: boolean, targetConversationId?: string | null) => {
      const target = targetConversationId ?? conversationIdRef.current;
      const me = myIdRef.current;
      if (!target || !me) return;
      if (typingStopTimer.current) {
        clearTimeout(typingStopTimer.current);
        typingStopTimer.current = null;
      }
      if (!typing) lastTypingSentAt.current = 0;
      typingChannels.current.get(target)?.send({
        userId: me,
        name: myNameRef.current,
        typing,
      });
    },
    [],
  );

  /**
   * Campo de texto: emite "digitando" com throttle de ~2 s. O texto
   * mora no ChatComposer (1.16.0) — aqui só o sinal, sem estado, para
   * digitar não redesenhar a conversa. Callback estável (refs).
   */
  const onDraftChange = useCallback(
    (value: string) => {
      const conversationId = conversationIdRef.current;
      if (!conversationId || !myIdRef.current) return;
      if (!value.trim()) {
        emitTyping(false);
        return;
      }
      const now = Date.now();
      if (now - lastTypingSentAt.current >= 2000) {
        lastTypingSentAt.current = now;
        emitTyping(true);
      }
      // Parou de digitar sem apagar: encerra o sinal depois de 3,5 s
      // (quem recebe também expira em ~4 s).
      if (typingStopTimer.current) clearTimeout(typingStopTimer.current);
      typingStopTimer.current = setTimeout(() => emitTyping(false), 3500);
    },
    [emitTyping],
  );

  const loadList = useCallback(
    async (mode: "initial" | "silent" | "refresh" = "silent") => {
      if (!myId) return;
      const seq = ++listSeq.current;
      if (mode === "initial") setListLoading(true);
      if (mode === "refresh") setRefreshing(true);
      const [peopleResult, summariesResult, groupResult] =
        await Promise.allSettled([
          fetchChatPeople(),
          fetchChatConversationList(myId),
          fetchGroupProfile(),
        ]);
      if (groupResult.status === "fulfilled") {
        setGroupProfile(groupResult.value);
      }
      if (seq !== listSeq.current) return;
      let nextError: string | null = null;
      let nextPeople = peopleRef.current;
      let nextSummaries = summariesRef.current;
      if (peopleResult.status === "fulfilled") {
        peopleById.current = new Map(
          peopleResult.value.map((p) => [p.id, p]),
        );
        nextPeople = peopleResult.value.filter((p) => p.id !== myId);
        setPeople(nextPeople);
      } else {
        nextError = traduzErroChat(peopleResult.reason);
      }
      if (summariesResult.status === "fulfilled") {
        nextSummaries = summariesResult.value;
        setSummaries(nextSummaries);
      } else {
        nextError = traduzErroChat(summariesResult.reason);
      }
      const bothFailed =
        peopleResult.status === "rejected" &&
        summariesResult.status === "rejected";
      const hasLocal =
        peopleRef.current.length > 0 || summariesRef.current.length > 0;
      if (bothFailed && hasLocal) {
        // Sem rede com cache: mostra o aparelho e avisa discreto,
        // sem tela de erro bloqueando a leitura.
        setListOffline(true);
        setListError(null);
      } else {
        setListOffline(false);
        setListError(nextError);
      }
      if (!bothFailed) {
        listCacheReady.current = true;
        void saveChatListCache(myId, nextPeople, nextSummaries);
      }
      setListLoading(false);
      setRefreshing(false);
    },
    [myId],
  );

  useEffect(() => {
    if (!session) return;
    // Cache primeiro (lista na hora, sem "Carregando conversas…"),
    // servidor em segundo plano fundindo por cima. listLoading já
    // nasce true e só aparece sem cache; "initial" fica para o botão
    // de tentar de novo.
    const userId = session.user.id;
    void (async () => {
      const cached = await loadChatListCache(userId);
      if (cached) {
        peopleById.current = new Map(cached.people.map((p) => [p.id, p]));
        setPeople(cached.people);
        setSummaries(cached.summaries);
        setListLoading(false);
      }
      listCacheReady.current = true;
      await loadList("silent");
    })();
    // Só na abertura da tela (e se a conta trocar); o realtime
    // mantém a lista viva depois disso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id]);

  // Voltando do perfil do grupo, nome/foto novos aparecem na hora.
  useFocusEffect(
    useCallback(() => {
      if (!myId) return;
      void fetchGroupProfile()
        .then(setGroupProfile)
        .catch(() => {});
    }, [myId]),
  );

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

  // Cache da lista sempre atual (não lidas, última mensagem, ticks):
  // qualquer mudança de estado grava com debounce curto.
  useEffect(() => {
    if (!myId || !listCacheReady.current) return;
    if (people.length === 0 && summaries.length === 0) return;
    const timer = setTimeout(
      () => void saveChatListCache(myId, people, summaries),
      1200,
    );
    return () => clearTimeout(timer);
  }, [groupProfile?.name, myId, people, summaries]);

  // Cache da conversa aberta: enviada reconciliada, recebida ao vivo
  // e apagada refletem aqui. Bolha pendente/falha é filtrada na
  // gravação (chat-cache), nunca vira mensagem confirmada. Debounce
  // de 1,5 s e assinatura de conteúdo no chat-cache (1.16.0): tick de
  // leitura sozinho não regrava as 200 mensagens, e mudança repetida
  // com o mesmo conteúdo não grava de novo.
  useEffect(() => {
    if (!myId || !conversationId || loadingChat) return;
    const timer = setTimeout(
      () =>
        void saveChatConversationCache(
          myId,
          conversationId,
          messages,
          participantsReadAtRef.current,
          hasOlder,
        ),
      1500,
    );
    return () => clearTimeout(timer);
  }, [conversationId, hasOlder, loadingChat, messages, myId]);

  // Canais de "digitando" (Broadcast): um por conversa conhecida
  // (resumos da lista + conversa aberta), para a bolha na conversa e
  // o "digitando..." na lista. Canal que sai do conjunto é fechado.
  const typingChannelIds = useMemo(() => {
    const ids = new Set(summaries.map((summary) => summary.conversationId));
    if (conversationId) ids.add(conversationId);
    return [...ids].sort();
  }, [conversationId, summaries]);
  useEffect(() => {
    const wanted = new Set(typingChannelIds);
    for (const id of typingChannelIds) {
      if (typingChannels.current.has(id)) continue;
      try {
        typingChannels.current.set(
          id,
          createChatTypingChannel(id, (signal) =>
            noteTypingSignal(id, signal),
          ),
        );
      } catch {
        // Sem Supabase não há digitando; o resto do chat já avisa.
      }
    }
    for (const [id, channel] of [...typingChannels.current]) {
      if (wanted.has(id)) continue;
      channel.close();
      typingChannels.current.delete(id);
      setTypingByConversation((current) => {
        if (!current[id]) return current;
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }, [noteTypingSignal, typingChannelIds]);

  // Fecha tudo ao sair da tela e avisa que parei de digitar.
  useEffect(() => {
    const channels = typingChannels.current;
    const timers = typingTimers.current;
    return () => {
      emitTyping(false);
      for (const channel of channels.values()) channel.close();
      channels.clear();
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      if (typingStopTimer.current) clearTimeout(typingStopTimer.current);
    };
    // Só no desmonte; emitTyping é estável.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openConversation = useCallback(
    async (
      next: Target,
      summary?: ChatConversationSummary | null,
      preEnsuredId?: string | null,
    ) => {
      const seq = ++openSeq.current;
      emitTyping(false);
      const summaryUnread = summary?.unreadCount ?? 0;
      const summaryMyReadAt =
        myId && summary ? (summary.participantsReadAt[myId] ?? null) : null;
      // Marco do limpar conversa conhecido pelo resumo; o servidor
      // confirma depois de garantir a conversa (pode ter limpado em
      // outro aparelho).
      let clearedAt = summary?.clearedAt ?? null;
      clearedAtRef.current = clearedAt;

      // Cache primeiro: se esta conversa já foi aberta, ela renderiza
      // do aparelho na hora (sem "Abrindo a conversa…") e o servidor
      // funde em segundo plano. A leitura do AsyncStorage é rápida o
      // bastante para a transição já deslizar com a conversa pronta.
      let cachedId: string | null =
        summary?.conversationId ?? preEnsuredId ?? null;
      let cachedMessages: ChatMessageDetailed[] = [];
      let cachedHasOlder = false;
      let showedCache = false;
      if (myId && cachedId) {
        const cached = await loadChatConversationCache(myId, cachedId);
        if (seq !== openSeq.current) return;
        if (cached) {
          showedCache = true;
          cachedMessages = clearedAt
            ? cached.messages.filter((m) => m.created_at > clearedAt!)
            : cached.messages;
          cachedHasOlder = cached.hasOlder;
        }
      }

      const pendingFor = (
        id: string,
        loaded: ChatMessageDetailed[],
      ): ChatMessageDetailed[] => {
        const loadedIds = new Set(loaded.map((m) => m.id));
        return [...pendingSends.current.values()]
          .filter(
            (pending) =>
              pending.conversationId === id &&
              !(pending.serverId && loadedIds.has(pending.serverId)),
          )
          .map((pending) => pending.message)
          .filter(
            (message) =>
              !loaded.some(
                (m) =>
                  findOptimisticMatch([message], m)?.clientId ===
                  message.clientId,
              ),
          );
      };

      setPageDirection("forward");
      setSelected(next);
      setError(null);
      setChatOffline(false);
      setReplyingTo(null);
      setHighlightedId(null);
      setPendingPhoto(null);
      setPendingFile(null);
      closeAttachSheet();
      setPendingBooking(null);
      if (showedCache && cachedId) {
        conversationIdRef.current = cachedId;
        setConversationId(cachedId);
        updateMessages(
          sortMessages([
            ...cachedMessages,
            ...pendingFor(cachedId, cachedMessages),
          ]),
        );
        setParticipantsReadAt(summary?.participantsReadAt ?? {});
        setHasOlder(cachedHasOlder);
        setLoadingChat(false);
        // Pílula de não lidas congelada no que havia ao abrir.
        setUnreadDivider(
          computeUnreadDivider(
            cachedMessages,
            summaryUnread,
            summaryMyReadAt,
            myId,
          ),
        );
      } else {
        conversationIdRef.current = null;
        setConversationId(null);
        updateMessages([]);
        setParticipantsReadAt(summary?.participantsReadAt ?? {});
        setHasOlder(false);
        setUnreadDivider(null);
        setLoadingChat(true);
      }
      try {
        // Consultas em paralelo onde é seguro (1.16.0): com o id já
        // conhecido (resumo da lista ou ensure adiantado), garantir a
        // conversa, marco de limpeza, mensagens e leitura partem
        // juntos — antes era ensure, depois marco, só então o resto.
        // Sem id conhecido, o ensure precisa vir primeiro.
        const ensurePromise = preEnsuredId
          ? Promise.resolve(preEnsuredId)
          : next.kind === "equipe"
            ? ensureTeamChat()
            : ensureDirectChat(next.person.id);
        const knownId = cachedId;
        let readAtFresh = true;
        const fetchRest = (id: string) =>
          Promise.all([
            myId
              ? fetchMyChatClearedAt(id, myId).catch(() => clearedAt)
              : Promise.resolve(clearedAt),
            fetchChatMessages(id, 200, undefined, clearedAt),
            // Ticks: se a consulta de leitura falhar, usa o resumo da
            // lista em vez de quebrar a abertura da conversa.
            fetchChatParticipantsReadAt(id).catch(() => {
              readAtFresh = false;
              return summary?.participantsReadAt ?? {};
            }),
          ]);
        const [id, [freshClearedAt, loadedRaw, readAt]] = knownId
          ? await Promise.all([ensurePromise, fetchRest(knownId)])
          : await ensurePromise.then(async (ensuredId) => {
              const rest = await fetchRest(ensuredId);
              return [ensuredId, rest] as const;
            });
        if (freshClearedAt) clearedAt = freshClearedAt;
        clearedAtRef.current = clearedAt;
        // Marco mais novo que o do resumo (limpou em outro aparelho):
        // o que foi buscado com o marco velho é filtrado aqui.
        const loaded = clearedAt
          ? loadedRaw.filter((m) => m.created_at > clearedAt!)
          : loadedRaw;
        if (clearedAt) {
          const mark = clearedAt;
          updateMessages((current) =>
            current.filter((m) => m.deliveryState || m.created_at > mark),
          );
        }
        if (seq !== openSeq.current) return;
        // Funde servidor com o que já está na tela (cache + realtime
        // que chegou durante a busca + otimistas), sem duplicar e
        // sem pulo de scroll. Janela completa do servidor (< 200)
        // substitui o cache; janela cheia une as duas.
        const current = messagesRef.current.filter(
          (m) =>
            m.conversation_id === id &&
            (!clearedAt || m.deliveryState || m.created_at > clearedAt),
        );
        let merged: ChatMessageDetailed[];
        if (loaded.length < 200) {
          const currentById = new Map(current.map((m) => [m.id, m]));
          merged = sortMessages([
            ...loaded.map((message) =>
              reuseIfSame(currentById.get(message.id), {
                ...message,
                clientId: currentById.get(message.id)?.clientId,
              }),
            ),
            ...pendingFor(id, loaded),
          ]);
        } else {
          const byId = new Map(current.map((m) => [m.id, m]));
          for (const message of loaded) {
            const existing = byId.get(message.id);
            byId.set(
              message.id,
              reuseIfSame(existing, {
                ...message,
                clientId: existing?.clientId,
                senderAvatarPath:
                  existing?.senderAvatarPath ?? message.senderAvatarPath,
                quoted: message.quoted ?? existing?.quoted ?? null,
              }),
            );
          }
          const optimistic = current.filter(
            (m) =>
              m.deliveryState &&
              !loaded.some(
                (server) =>
                  findOptimisticMatch([m], server)?.clientId === m.clientId,
              ),
          );
          merged = sortMessages([...byId.values(), ...optimistic]);
        }
        conversationIdRef.current = id;
        setConversationId(id);
        updateMessages(merged);
        setParticipantsReadAt(readAt);
        setHasOlder(loaded.length >= 200);
        setChatOffline(false);
        if (!showedCache) {
          setUnreadDivider(
            computeUnreadDivider(
              loaded,
              // Leitura fresca manda: resumo velho não inventa não lida.
              readAtFresh ? 0 : summaryUnread,
              myId ? (readAt[myId] ?? summaryMyReadAt) : null,
              myId,
            ),
          );
        }
        // Abrir zera as não lidas desta conversa (lista e selo).
        setSummaries((currentSummaries) =>
          currentSummaries.map((summaryItem) =>
            summaryItem.conversationId === id
              ? { ...summaryItem, unreadCount: 0 }
              : summaryItem,
          ),
        );
        const last = loaded[loaded.length - 1];
        if (myId && last) void markChatRead(id, myId, last.created_at);
        if (myId) {
          void saveChatConversationCache(
            myId,
            id,
            merged,
            readAt,
            loaded.length >= 200,
          );
        }
      } catch (e) {
        if (seq !== openSeq.current) return;
        if (showedCache) {
          // Sem rede com cache: leitura continua do aparelho, com
          // aviso discreto — nada de tela de erro.
          setChatOffline(true);
          setError(null);
        } else {
          conversationIdRef.current = null;
          setConversationId(null);
          updateMessages([]);
          setError(traduzErroChat(e));
        }
      } finally {
        if (seq === openSeq.current) setLoadingChat(false);
      }
    },
    [emitTyping, myId, setPendingBooking, updateMessages],
  );

  const handledPersonIdParam = useRef<string | null>(null);
  useEffect(() => {
    if (!personIdParam || handledPersonIdParam.current === personIdParam) {
      return;
    }
    handledPersonIdParam.current = personIdParam;
    let mounted = true;
    // Pessoa e conversa garantida em paralelo (1.16.0): antes a
    // abertura só começava depois de buscar a pessoa.
    void Promise.all([
      fetchChatPerson(personIdParam),
      ensureDirectChat(personIdParam).catch(() => null),
    ])
      .then(([person, ensuredId]) => {
        if (mounted && person) {
          void openConversation({ kind: "direta", person }, null, ensuredId);
        }
      })
      .catch(() => {
        // Sem a pessoa, fica na lista de conversas.
      });
    return () => {
      mounted = false;
    };
  }, [personIdParam, openConversation]);

  const backToList = useCallback(() => {
    openSeq.current += 1;
    Keyboard.dismiss();
    emitTyping(false);
    const serverMessages = messages.filter((m) => !m.deliveryState);
    const last = serverMessages[serverMessages.length - 1];
    if (conversationId && myId && last) {
      void markChatRead(conversationId, myId, last.created_at);
      void saveChatConversationCache(
        myId,
        conversationId,
        messages,
        participantsReadAt,
        hasOlder,
      );
    }
    conversationIdRef.current = null;
    clearedAtRef.current = null;
    setPageDirection("back");
    setSelected(null);
    setConversationId(null);
    updateMessages([]);
    setError(null);
    setChatOffline(false);
    setUnreadDivider(null);
    setReplyingTo(null);
    setPendingPhoto(null);
    setPendingFile(null);
    closeAttachSheet();
    setPendingBooking(null);
    setHighlightedId(null);
    void loadList("silent");
  }, [
    conversationId,
    emitTyping,
    hasOlder,
    loadList,
    messages,
    myId,
    participantsReadAt,
    setPendingBooking,
    updateMessages,
  ]);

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
  // Tela de legenda sem Modal (1.14.2): o voltar do Android fecha
  // só ela, sem onRequestClose. Registrado depois do voltar da
  // conversa, então é chamado antes dele.
  useEffect(() => {
    if (!pendingPhoto && !pendingFile) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setPendingPhoto(null);
      setPendingFile(null);
      setCaption("");
      return true;
    });
    return () => sub.remove();
  }, [pendingPhoto, pendingFile]);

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
        // Anterior ao meu marco de limpeza não volta para mim.
        if (
          clearedAtRef.current &&
          message.created_at <= clearedAtRef.current
        ) {
          return;
        }
        // Chegou mensagem de quem estava digitando: a bolha some.
        clearTypingUser(conversationId, message.sender_id);
        updateMessages((current) => {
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
            senderRole:
              person?.role ??
              (message.sender_id === myId
                ? (profile?.role ?? "profissional")
                : "profissional"),
            senderAvatarPath: person?.avatar_path ?? null,
            quoted: quotedOriginal
              ? quotedFromMessage(quotedOriginal)
              : null,
          };
          // Eco da minha própria mensagem otimista (chegou antes do
          // retorno do insert): reconcilia na mesma bolha, sem
          // duplicar e sem animar de novo.
          const optimistic = findOptimisticMatch(current, detailed);
          if (optimistic?.clientId) {
            const pending = pendingSends.current.get(optimistic.clientId);
            if (pending) pending.serverId = detailed.id;
            return sortMessages(
              current.map((m) =>
                m.clientId === optimistic.clientId
                  ? {
                      ...detailed,
                      clientId: optimistic.clientId,
                      senderAvatarPath:
                        optimistic.senderAvatarPath ??
                        detailed.senderAvatarPath,
                      quoted: detailed.quoted ?? optimistic.quoted,
                    }
                  : m,
              ),
            );
          }
          return sortMessages([...current, detailed]);
        });
        if (message.reply_to_id) {
          // Citada fora do carregado: busca o resumo e completa a bolha.
          void fetchChatMessage(message.id)
            .then((full) => {
              if (!full?.quoted) return;
              updateMessages((current) =>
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
        // o que chegou (ou foi apagado) enquanto estava fora. Na
        void fetchChatMessages(
          conversationId,
          200,
          undefined,
          clearedAtRef.current,
        )
          .then((loaded) => {
            updateMessages((current) => {
              let next = [...current];
              for (const message of loaded) {
                const existingIndex = next.findIndex(
                  (m) => m.id === message.id,
                );
                if (existingIndex >= 0) {
                  const existing = next[existingIndex];
                  next[existingIndex] = reuseIfSame(existing, {
                    ...message,
                    clientId: existing.clientId,
                    senderAvatarPath:
                      existing.senderAvatarPath ??
                      message.senderAvatarPath,
                    quoted: message.quoted ?? existing.quoted,
                  });
                  continue;
                }
                const optimistic = findOptimisticMatch(next, message);
                if (optimistic?.clientId) {
                  const pending = pendingSends.current.get(
                    optimistic.clientId,
                  );
                  if (pending) pending.serverId = message.id;
                  next = next.map((m) =>
                    m.clientId === optimistic.clientId
                      ? {
                          ...message,
                          clientId: optimistic.clientId,
                          senderAvatarPath:
                            optimistic.senderAvatarPath ??
                            message.senderAvatarPath,
                          quoted: message.quoted ?? optimistic.quoted,
                        }
                      : m,
                  );
                  continue;
                }
                next.push(message);
              }
              return sortMessages(next);
            });
          })
          .catch(() => {});
        refreshReadAt();
      },
      (updated) => {
        // Apagar chega como UPDATE: a bolha vira "Mensagem apagada" e
        // quem citou essa mensagem passa a mostrar o mesmo.
        updateMessages((current) =>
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
    // Tick azul ao vivo: assinatura de chat_participants (migration
    // 20261214214500 põe a tabela na publicação) + reconsulta espaçada
    // como rede de segurança (socket caído, migration não rodada).
    const unsubscribeRead = subscribeChatParticipantsRead(
      conversationId,
      (userId, readAt) => mergeReadAt({ [userId]: readAt }),
    );
    const poll = setInterval(refreshReadAt, 60000);
    return () => {
      unsubscribeMessages();
      unsubscribeRead();
      clearInterval(poll);
    };
    // profile só para o nome de reserva da própria mensagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearTypingUser, conversationId, myId, updateMessages]);

  const openTypingUsers = conversationId
    ? Object.entries(typingByConversation[conversationId] ?? {}).map(
        ([id, user]) => ({
          id,
          name: user.name,
          role: people.find((person) => person.id === id)?.role,
        }),
      )
    : [];
  // Uma rolagem só (1.16.0): a lista invertida fica ancorada no fim
  // sozinha; rolagem programática só ao enviar (voltar ao fim) e ao
  // tocar numa citação. Mensagem recebida não puxa quem está lendo
  // o histórico.
  const scrollToLatest = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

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
        title: groupProfile?.name ?? "Equipe da clínica",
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
        status: "inativo",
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

  // Aquece a galeria ao abrir o chat (1.15.5): hidrata do cache
  // persistido e, se a permissão já estiver liberada, atualiza por
  // trás sem pedir nada — tocar no clip encontra as fotos prontas.
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    void (async () => {
      if (galleryMemoryCache.length === 0) {
        try {
          const raw = await AsyncStorage.getItem(GALLERY_CACHE_KEY);
          if (!cancelled && raw) {
            const cached = JSON.parse(raw) as GalleryPhoto[];
            if (Array.isArray(cached) && cached.length > 0) {
              galleryMemoryCache = cached;
              setGalleryPhotos((current) =>
                current.length > 0 ? current : cached,
              );
            }
          }
        } catch {
          // Cache ilegível: a leitura normal resolve.
        }
      }
      if (!cancelled) {
        setTimeout(() => {
          if (!cancelled) {
            void loadGalleryPhotos(true, { silent: true });
          }
        }, 600);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Só quando a sessão entra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id]);

  // Handlers estáveis das bolhas (1.16.0): a bolha é memo e recebe
  // sempre as mesmas funções (a mensagem vai como argumento); a
  // implementação atual mora num ref atualizado a cada render.
  const rowHandlersRef = useRef({
    copy: (_message: ChatMessageDetailed) => {},
    reply: (_message: ChatMessageDetailed) => {},
    remove: (_message: ChatMessageDetailed) => {},
    retry: (_message: ChatMessageDetailed) => {},
    discard: (_message: ChatMessageDetailed) => {},
    openFile: (_message: ChatMessageDetailed) => {},
    downloadFile: (_message: ChatMessageDetailed) => {},
    sender: (_message: ChatMessageDetailed) => {},
    quote: (_quotedId: string) => {},
  });
  useEffect(() => {
    rowHandlersRef.current = {
      copy: (message) => void copyMessage(message),
      reply: (message) => startReply(message),
      remove: (message) => void deleteMessage(message),
      retry: (message) => retryPending(message),
      discard: (message) => discardPending(message),
      openFile: (message) => void openOrDownloadFile(message, "abrir"),
      downloadFile: (message) =>
        void openOrDownloadFile(message, "baixar"),
      sender: (message) => {
        const person =
          message.sender_id === myId
            ? profile && myId
              ? {
                  id: myId,
                  display_name: profile.display_name,
                  role: profile.role,
                  status: profile.status,
                  avatar_path: profile.avatar_path,
                }
              : null
            : peopleById.current.get(message.sender_id);
        if (person) openProfile(person);
      },
      quote: (quotedId) => goToQuoted(quotedId),
    };
  });
  const onRowCopy = useCallback(
    (message: ChatMessageDetailed) => rowHandlersRef.current.copy(message),
    [],
  );
  const onRowReply = useCallback(
    (message: ChatMessageDetailed) => rowHandlersRef.current.reply(message),
    [],
  );
  const onRowDelete = useCallback(
    (message: ChatMessageDetailed) => rowHandlersRef.current.remove(message),
    [],
  );
  const onRowRetry = useCallback(
    (message: ChatMessageDetailed) => rowHandlersRef.current.retry(message),
    [],
  );
  const onRowDiscard = useCallback(
    (message: ChatMessageDetailed) =>
      rowHandlersRef.current.discard(message),
    [],
  );
  const onRowOpenFile = useCallback(
    (message: ChatMessageDetailed) =>
      rowHandlersRef.current.openFile(message),
    [],
  );
  const onRowDownloadFile = useCallback(
    (message: ChatMessageDetailed) =>
      rowHandlersRef.current.downloadFile(message),
    [],
  );
  const onRowSenderPress = useCallback(
    (message: ChatMessageDetailed) =>
      rowHandlersRef.current.sender(message),
    [],
  );
  const onRowQuotePress = useCallback(
    (quotedId: string) => rowHandlersRef.current.quote(quotedId),
    [],
  );

  // Lista invertida (1.16.0): dados da mais nova para a mais antiga;
  // só as bolhas visíveis montam (antes eram as 200 de uma vez, cada
  // uma com gesto, menu e animações próprios, mesmo fora da tela).
  const reversedMessages = useMemo(
    () => [...messages].reverse(),
    [messages],
  );
  const selectedKind = selected?.kind;
  const renderMessage = useCallback(
    ({
      item: message,
      index,
    }: {
      item: ChatMessageDetailed;
      index: number;
    }) => {
      // Na lista invertida, a vizinha mais antiga é a próxima do array.
      const older = reversedMessages[index + 1];
      const day = dayKeyOf(new Date(message.created_at));
      const olderDay = older
        ? dayKeyOf(new Date(older.created_at))
        : null;
      const newDay = day !== olderDay;
      const firstInRun =
        newDay || !older || older.sender_id !== message.sender_id;
      const mine = message.sender_id === myId;
      const showUnreadPill =
        unreadDivider !== null &&
        (unreadDivider.beforeId === message.id ||
          (!older &&
            !messagesRef.current.some(
              (m) => m.id === unreadDivider.beforeId,
            )));
      const ticks: TickState =
        !mine || message.deleted_at
          ? "none"
          : message.deliveryState === "enviando"
            ? "pending"
            : message.deliveryState === "falhou"
              ? "failed"
              : tickState(participantsReadAt, myId, message.created_at);
      return (
        <>
          <ChatMessageRow
            message={message}
            mine={mine}
            myId={myId}
            showSenderName={
              selectedKind === "equipe" &&
              firstInRun &&
              (message.sender_id !== myId ||
                message.senderRole === "desenvolvedor")
            }
            onSenderPress={onRowSenderPress}
            firstInRun={firstInRun}
            ticks={ticks}
            highlighted={highlightedId === message.id}
            onCopy={onRowCopy}
            onReply={onRowReply}
            onDelete={onRowDelete}
            onQuotePress={onRowQuotePress}
            onPhotoPress={setViewingPhoto}
            onRetry={onRowRetry}
            onOpenFile={onRowOpenFile}
            onDownloadFile={onRowDownloadFile}
            onDiscard={onRowDiscard}
          />
          {/* Invertida: o que vem depois no item aparece ACIMA na
              tela — separador de data e pílula de não lidas ficam
              sobre a mensagem, como antes. */}
          {showUnreadPill && unreadDivider ? (
            <UnreadPill count={unreadDivider.count} />
          ) : null}
          {newDay ? <DateSeparator day={day} /> : null}
        </>
      );
    },
    [
      highlightedId,
      myId,
      onRowCopy,
      onRowDelete,
      onRowDiscard,
      onRowDownloadFile,
      onRowOpenFile,
      onRowQuotePress,
      onRowReply,
      onRowRetry,
      onRowSenderPress,
      participantsReadAt,
      reversedMessages,
      selectedKind,
      unreadDivider,
    ],
  );
  // Respiro entre bolhas como separador da lista (1.17.0), não como
  // margem da bolha: na lista invertida a margem saía irregular
  // (sequência da mesma pessoa com respiro grande e troca de pessoa
  // colada). A altura é decidida pelo par: mesma pessoa 2, troca de
  // pessoa 10, virada de dia 0 (a pílula de data já traz o respiro
  // dela).
  //
  // Correção 1.17.1: na FlatList, o ItemSeparatorComponent recebe só
  // highlighted e leadingItem. trailingItem existe na SectionList,
  // não aqui — ler trailingItem.created_at derrubava o app ao abrir
  // qualquer conversa com mais de uma mensagem. Por isso a altura de
  // cada par é calculada antes, a partir da lista invertida (a
  // vizinha mais antiga é a próxima do array), e o separador só lê o
  // leadingItem que a FlatList realmente entrega.
  const messageSeparatorHeights = useMemo(() => {
    const heights = new Map<string, number>();
    for (let index = 0; index < reversedMessages.length - 1; index += 1) {
      const message = reversedMessages[index];
      const older = reversedMessages[index + 1];
      if (!message || !older) continue;
      const newDay =
        dayKeyOf(new Date(message.created_at)) !==
        dayKeyOf(new Date(older.created_at));
      heights.set(
        message.clientId ?? message.id,
        newDay ? 0 : message.sender_id === older.sender_id ? 2 : 10,
      );
    }
    return heights;
  }, [reversedMessages]);
  const renderMessageSeparator = useCallback(
    ({
      leadingItem,
    }: {
      leadingItem?: ChatMessageDetailed | null;
    }) => {
      const height = leadingItem
        ? (messageSeparatorHeights.get(
            leadingItem.clientId ?? leadingItem.id,
          ) ?? 0)
        : 0;
      return <View style={{ height }} />;
    },
    [messageSeparatorHeights],
  );
  // Citação do composer e ações do + estáveis: o composer é memo e
  // digitar não pode remontar menu/ícone a cada tecla.
  const composerQuote = useMemo(
    () =>
      replyingTo
        ? {
            name:
              replyingTo.sender_id === myId
                ? "Você"
                : firstName(replyingTo.senderName),
            text:
              replyingTo.body ??
              (() => {
                const card = bookingCardFromMessage(replyingTo);
                return card
                  ? bookingCardText(card)
                  : replyingTo.file_name
                    ? replyingTo.file_name
                    : replyingTo.attachment_path
                      ? "Foto"
                      : "";
              })(),
            nameColor:
              replyingTo.sender_id === myId
                ? wa.greenText
                : nameColor(replyingTo.sender_id, scheme),
            backgroundColor: scheme === "dark" ? "#182229" : "#F0F2F5",
            barColor: wa.green,
            onCancel: () => setReplyingTo(null),
          }
        : null,
    [myId, replyingTo, scheme, wa.green, wa.greenText],
  );
  const composerActions = useMemo(
    () => [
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
    ],
    [colors.primary],
  );
  const onComposerFocus = useCallback(() => {
    // Foco no campo: a folha monta atrás do teclado que sobe — ou,
    // se ela estava revelada, o teclado volta cobrindo ela. Nos dois
    // casos o espaço embaixo do input não muda e ele fica parado.
    coverAttachWithKeyboard();
    // Sem rolagem aqui: a lista invertida mantém o fim visível
    // quando a área encolhe com o teclado (1.16.0).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onComposerAction = useCallback((action: string) => {
    if (action === "minha-reserva") void openBookingConfirm();
    // openBookingConfirm é função da tela; o callback fica estável.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onComposerClip = useCallback(() => {
    const mode = attachModeRef.current;
    if (mode === "keyboard") revealAttachSheet();
    else if (mode === "sheet") restoreKeyboardOverAttach();
    else openAttachSheet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onComposerCamera = useCallback(() => {
    closeAttachSheet();
    void pickPhoto("camera");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Callbacks estáveis da galeria (1.18.0): a folha é memo e a grade
  // virtualizada; página nova não redesenha a conversa nem as
  // miniaturas que já estavam. A implementação atual mora no ref,
  // atualizado a cada render logo abaixo.
  const galleryActionsRef = useRef({
    document: () => {},
    permit: () => {},
    select: (_photo: GalleryPhoto) => {},
    endReached: () => {},
  });
  galleryActionsRef.current = {
    document: () => {
      closeAttachSheet();
      void pickFile();
    },
    permit: () => void loadGalleryPhotos(true, { force: true }),
    select: (photo) => void selectGalleryPhoto(photo),
    endReached: () => {
      if (galleryHasNext) void loadGalleryPhotos(false);
    },
  };
  const onGalleryDocument = useCallback(
    () => galleryActionsRef.current.document(),
    [],
  );
  const onGalleryPermit = useCallback(
    () => galleryActionsRef.current.permit(),
    [],
  );
  const onGallerySelect = useCallback(
    (photo: GalleryPhoto) => galleryActionsRef.current.select(photo),
    [],
  );
  const onGalleryEndReached = useCallback(
    () => galleryActionsRef.current.endReached(),
    [],
  );

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  /** Atualiza a bolha otimista guardada e, se a conversa está aberta, a tela. */
  function patchPendingMessage(
    pending: PendingSend,
    patch: Partial<ChatMessageDetailed>,
  ) {
    pending.message = { ...pending.message, ...patch };
    if (conversationIdRef.current !== pending.conversationId) return;
    updateMessages((current) =>
      current.map((m) =>
        m.clientId === pending.clientId ? { ...m, ...patch } : m,
      ),
    );
  }

  /**
   * Entrega um envio otimista em segundo plano: foto sobe, insert
   * acontece e a bolha local é reconciliada com a linha real. Se o
   * eco do Realtime já reconciliou, o retorno não duplica. Falha
   * marca a bolha como não enviada (texto/foto preservados) para
   * tentar de novo — nada volta para o campo.
   */
  async function deliverPending(pending: PendingSend) {
    if (pending.inFlight || !myId) return;
    pending.inFlight = true;
    patchPendingMessage(pending, {
      deliveryState: "enviando",
      uploadProgress: pending.photo || pending.file ? 0 : undefined,
    });
    // Progresso do upload na bolha, sem re-render a cada evento
    // da rede: só quando o percentual inteiro muda.
    let lastPercent = -1;
    const onUploadProgress = (percent: number) => {
      if (percent === lastPercent) return;
      lastPercent = percent;
      patchPendingMessage(pending, { uploadProgress: percent });
    };
    let uploadedNow: string | null = null;
    let uploadedFileSize: number | null = null;
    try {
      const attachment = pending.photo
        ? {
            path:
              pending.uploadedPath ??
              (uploadedNow = await uploadChatPhoto(
                pending.conversationId,
                myId,
                pending.photo.uri,
                pending.photo.mimeType,
                pending.photo.size ?? 0,
                onUploadProgress,
              )),
            width: pending.photo.width,
            height: pending.photo.height,
          }
        : pending.file
          ? await (async () => {
              const file = pending.file!;
              if (!pending.uploadedPath) {
                const uploaded = await uploadChatFile(
                  pending.conversationId,
                  myId,
                  file.uri,
                  file.name,
                  file.mimeType,
                  file.size,
                  onUploadProgress,
                );
                uploadedNow = uploaded.path;
                uploadedFileSize = uploaded.size;
              }
              return {
                path: pending.uploadedPath ?? uploadedNow!,
                name: file.name,
                mimeType: file.mimeType,
                // Tamanho confirmado no preparo do upload (seletor
                // ou metadado) manda sobre o do seletor, que pode
                // vir 0 em alguns gerenciadores.
                size: uploadedFileSize ?? file.size,
              };
            })()
          : null;
      if (uploadedNow) {
        pending.uploadedPath = uploadedNow;
        patchPendingMessage(pending, { attachment_path: uploadedNow });
      }
      const sent = await sendChatMessage(
        pending.conversationId,
        myId,
        pending.text,
        pending.quoting?.id ?? null,
        attachment,
      ).catch((e: unknown) => {
        // Etapa distinguível no toast (0.29.3): o arquivo já subiu,
        // quem falhou foi o registro da mensagem no banco.
        if (attachment) {
          throw new Error(
            `registrar mensagem: o arquivo subiu, mas a mensagem não foi gravada (${e instanceof Error ? e.message : "erro desconhecido"})`,
          );
        }
        throw e;
      });
      if (pending.serverId && pending.serverId !== sent.id) {
        // O eco de uma tentativa anterior já reconciliou esta bolha;
        // não mostrar a duplicata localmente.
        pendingSends.current.delete(pending.clientId);
        return;
      }
      pending.serverId = sent.id;
      const complete: ChatMessageDetailed = {
        ...sent,
        clientId: pending.clientId,
        senderName: profile?.display_name ?? sent.senderName,
        senderRole: profile?.role ?? sent.senderRole,
        senderAvatarPath:
          pending.message.senderAvatarPath ?? sent.senderAvatarPath,
        quoted:
          sent.quoted ??
          (pending.quoting ? quotedFromMessage(pending.quoting) : null),
      };
      pending.message = complete;
      pendingSends.current.delete(pending.clientId);
      if (conversationIdRef.current === pending.conversationId) {
        updateMessages((current) => {
          if (current.some((m) => m.clientId === pending.clientId)) {
            return sortMessages(
              current.map((m) =>
                m.clientId === pending.clientId
                  ? {
                      ...complete,
                      quoted: complete.quoted ?? m.quoted,
                    }
                  : m,
              ),
            );
          }
          if (current.some((m) => m.id === complete.id)) return current;
          return sortMessages([...current, complete]);
        });
      }
    } catch (e) {
      if (pending.serverId) {
        // O servidor gravou (o eco chegou); só a resposta se perdeu.
        pendingSends.current.delete(pending.clientId);
        return;
      }
      if (uploadedNow) {
        // Insert falhou: a foto órfã sai do Storage e a nova
        // tentativa sobe de novo a partir da URI local.
        if (pending.file) void removeChatFile(uploadedNow);
        else void removeChatPhoto(uploadedNow);
        pending.uploadedPath = null;
        patchPendingMessage(pending, { attachment_path: null });
      }
      patchPendingMessage(pending, {
        deliveryState: "falhou",
        uploadProgress: undefined,
      });
      const stageDetail =
        e instanceof Error &&
        /^(preparar arquivo|subir arquivo|preparar foto|subir foto|registrar mensagem):/.test(e.message)
          ? `${e.message}.`
          : traduzErroChat(e);
      toast("Mensagem não enviada", {
        description: `${stageDetail} Toque na mensagem para tentar de novo.`,
        status: "error",
      });
    } finally {
      pending.inFlight = false;
    }
  }

  function retryPending(message: ChatMessageDetailed) {
    if (!message.clientId) return;
    const pending = pendingSends.current.get(message.clientId);
    if (pending) void deliverPending(pending);
  }

  function discardPending(message: ChatMessageDetailed) {
    if (!message.clientId) return;
    const pending = pendingSends.current.get(message.clientId);
    if (pending?.uploadedPath) {
      if (pending.file) void removeChatFile(pending.uploadedPath);
      else void removeChatPhoto(pending.uploadedPath);
    }
    pendingSends.current.delete(message.clientId);
    updateMessages((current) =>
      current.filter((m) => m.clientId !== message.clientId),
    );
  }

  /**
   * Envio otimista: a bolha aparece na hora (relógio de "enviando"),
   * o campo limpa imediatamente e dá para mandar várias seguidas.
   * Antes a bolha só aparecia depois do insert + uma consulta extra
   * de avatares — era esse o delay, não o Expo Go.
   */
  function onSend(
    text: string,
    photo: PendingPhoto | null = pendingPhoto,
    file: PendingFile | null = pendingFile,
  ) {
    if (!conversationId || !myId) return;
    if (!text.trim() && !photo && !file) return;
    const quoting = replyingTo;
    clientSeq.current += 1;
    const clientId = `local-${clientSeq.current}`;
    const optimistic: ChatMessageDetailed = {
      id: clientId,
      clientId,
      conversation_id: conversationId,
      sender_id: myId,
      kind: "texto",
      body: text.trim() ? text.trim() : null,
      exchange_id: null,
      payload: {},
      reply_to_id: quoting?.id ?? null,
      deleted_at: null,
      attachment_path: null,
      attachment_width: photo?.width ?? null,
      attachment_height: photo?.height ?? null,
      file_name: file?.name ?? null,
      file_mime_type: file?.mimeType ?? null,
      file_size: file?.size ?? null,
      created_at: new Date().toISOString(),
      senderName: profile?.display_name ?? "Você",
      senderRole: profile?.role ?? "profissional",
      senderAvatarPath: profile?.avatar_path ?? null,
      quoted: quoting ? quotedFromMessage(quoting) : null,
      deliveryState: "enviando",
      localPhotoUri: photo?.uri,
      uploadProgress: photo || file ? 0 : undefined,
    };
    const pending: PendingSend = {
      clientId,
      conversationId,
      text,
      quoting,
      photo,
      file,
      message: optimistic,
      uploadedPath: null,
      serverId: null,
      inFlight: false,
    };
    pendingSends.current.set(clientId, pending);
    updateMessages((current) => sortMessages([...current, optimistic]));
    // Enviar volta ao fim da conversa (a única rolagem do envio).
    scrollToLatest();
    setCaption("");
    setPendingPhoto(null);
    setPendingFile(null);
    setReplyingTo(null);
    emitTyping(false);
    void deliverPending(pending);
  }

  async function copyMessage(message: ChatMessageDetailed) {
    const card = bookingCardFromMessage(message);
    const text =
      message.body ??
      message.file_name ??
      (card ? bookingCardText(card) : null);
    if (!text) return;
    try {
      await Clipboard.setStringAsync(text);
      toast("Mensagem copiada", { status: "success" });
    } catch {
      toast("Não deu para copiar a mensagem", { status: "error" });
    }
  }

  function startReply(message: ChatMessageDetailed) {
    // Citar exige id do servidor; bolha otimista ainda não tem.
    if (message.deleted_at || message.deliveryState) return;
    setReplyingTo(message);
    // Citar já chama o teclado: foco depois que a barra de citação
    // monta e o menu flutuante fecha, senão o foco se perde.
    setTimeout(() => promptInputRef.current?.focus(), 80);
  }

  async function deleteMessage(message: ChatMessageDetailed) {
    if (message.deliveryState) return;
    try {
      const deletedAt = await deleteChatMessage(message.id);
      // A foto sai do Storage também (a leitura já cai com o soft
      // delete, porque a policy exige mensagem viva apontando pra ela).
      if (message.attachment_path) {
        if (message.file_name) void removeChatFile(message.attachment_path);
        else void removeChatPhoto(message.attachment_path);
      }
      updateMessages((current) =>
        current.map((m) => {
          let next = m;
          if (m.id === message.id) {
            next = {
              ...next,
              body: null,
              payload: {},
              deleted_at: deletedAt,
              attachment_path: null,
              file_name: null,
              file_mime_type: null,
              file_size: null,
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
                fileName: null,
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


  async function loadGalleryPhotos(
    reset: boolean,
    options?: { silent?: boolean; force?: boolean },
  ) {
    if (galleryLoadingRef.current) return;
    // Recém-carregada: abrir a folha de novo não relê o aparelho.
    if (
      reset &&
      !options?.force &&
      galleryMemoryCache.length > 0 &&
      Date.now() - galleryLoadedAt < GALLERY_FRESH_MS
    ) {
      return;
    }
    galleryLoadingRef.current = true;
    setGalleryLoading(true);
    try {
      const MediaLibrary = await import("expo-media-library/legacy");
      // Acesso limitado (Android 14+/iOS) também lista as fotos
      // compartilhadas: granted pode vir false com accessPrivileges
      // "limited", e isso não é negação.
      const hasAccess = (permission: {
        granted: boolean;
        accessPrivileges?: string;
      }) =>
        permission.granted || permission.accessPrivileges === "limited";
      let permission = await MediaLibrary.getPermissionsAsync(false, [
        "photo",
      ]);
      if (
        !hasAccess(permission) &&
        permission.canAskAgain &&
        !options?.silent
      ) {
        permission = await MediaLibrary.requestPermissionsAsync(false, [
          "photo",
        ]);
      }
      if (!hasAccess(permission)) {
        if (options?.silent) return;
        // Sem permissão, cache nenhum aparece: apaga e mostra o
        // estado sem acesso.
        galleryMemoryCache = [];
        galleryLoadedAt = 0;
        void AsyncStorage.removeItem(GALLERY_CACHE_KEY).catch(
          () => undefined,
        );
        setGalleryDenied(true);
        setGalleryPhotos([]);
        return;
      }
      setGalleryDenied(false);
      const page = await MediaLibrary.getAssetsAsync({
        first: GALLERY_PAGE_SIZE,
        after: reset ? undefined : galleryCursor,
        mediaType: [MediaLibrary.MediaType.photo],
        sortBy: [[MediaLibrary.SortBy.creationTime, false]],
      });
      const photos = page.assets.map((asset) => ({
        id: asset.id,
        uri: asset.uri,
        filename: asset.filename,
        width: asset.width,
        height: asset.height,
      }));
      if (reset) {
        galleryMemoryCache = photos;
        galleryLoadedAt = Date.now();
        void AsyncStorage.setItem(
          GALLERY_CACHE_KEY,
          JSON.stringify(photos),
        ).catch(() => undefined);
      }
      setGalleryPhotos((current) => {
        if (reset) return photos;
        // Append deduplicado por id: página repetida (cursor velho,
        // refresh no meio) não entra duas vezes na grade.
        const seen = new Set(current.map((photo) => photo.id));
        const fresh = photos.filter((photo) => !seen.has(photo.id));
        return fresh.length > 0 ? [...current, ...fresh] : current;
      });
      setGalleryCursor(page.endCursor);
      setGalleryHasNext(page.hasNextPage);
    } catch (e) {
      // Com fotos em cache na tela, uma falha de atualização não
      // derruba a folha nem vira toast: ela segue com o que tem.
      if (options?.silent || galleryMemoryCache.length > 0) return;
      // Sem toast genérico: no Expo Go o manifesto do app hospedeiro
      // não declara READ_MEDIA_IMAGES (o plugin só vale na build do
      // Superar), então a leitura embutida falha mesmo liberando. A
      // folha mostra o estado sem acesso com saída pelo seletor do
      // sistema; o erro real vai na descrição pra diagnóstico.
      setGalleryDenied(true);
      setGalleryPhotos([]);
      const detail = e instanceof Error ? e.message : String(e);
      toast("Não deu para ler as fotos do aparelho", {
        description: detail,
        status: "error",
      });
    } finally {
      galleryLoadingRef.current = false;
      setGalleryLoading(false);
    }
  }

  /** Folha entra instantânea (atrás do teclado) e volta a animar
   * depois que ele assenta, pra fechar/arrastar animarem normal. */
  function armAttachInstant() {
    setAttachSheetInstant(true);
    if (attachInstantTimerRef.current)
      clearTimeout(attachInstantTimerRef.current);
    attachInstantTimerRef.current = setTimeout(
      () => setAttachSheetInstant(false),
      400,
    );
  }

  /** Grade monta um instante depois da casca atrás do teclado. */
  function armAttachGallery() {
    if (attachGalleryTimerRef.current)
      clearTimeout(attachGalleryTimerRef.current);
    attachGalleryTimerRef.current = setTimeout(
      () => setAttachGalleryReady(true),
      400,
    );
  }

  /**
   * Campo focado: a folha monta atrás do teclado que está subindo
   * (ou continua lá, se já estava revelada e ele vai cobrir).
   * Teclado flutuante conhecido cai pro padding de antes.
   */
  function coverAttachWithKeyboard() {
    if (keyboardFloatingRef.current) {
      applyPredictedKeyboardPadding();
      return;
    }
    setKeyboardPadding(0);
    if (attachModeRef.current === "closed") {
      armAttachInstant();
      setAttachSheetPresent(true);
      setAttachGalleryReady(false);
      armAttachGallery();
      // Aquece sem pedir permissão: revelar depois pede se faltar.
      void loadGalleryPhotos(true, { silent: true });
    }
    setAttachModeBoth("keyboard");
  }

  /** Clip com o teclado aberto: só dispensa o teclado; a folha que
   * já estava atrás é revelada pela animação do sistema. */
  function revealAttachSheet() {
    attachCameFromKeyboardRef.current = true;
    attachRevealIntentRef.current = true;
    setAttachGalleryReady(true);
    setAttachModeBoth("sheet");
    promptInputRef.current?.blur();
    Keyboard.dismiss();
    void loadGalleryPhotos(true);
  }

  /** Clip/campo com a folha revelada: o teclado volta cobrindo ela,
   * input parado. A folha continua montada atrás. */
  function restoreKeyboardOverAttach() {
    setAttachModeBoth("keyboard");
    promptInputRef.current?.focus();
  }

  /**
   * Fecha a folha de vez. Revelada, desce animada e o input desce
   * junto. Coberta pelo teclado (câmera, sair da conversa), desmonta
   * na hora e dispensa o teclado — ela estava invisível mesmo.
   */
  function closeAttachSheet() {
    const mode = attachModeRef.current;
    attachRevealIntentRef.current = false;
    attachCameFromKeyboardRef.current = false;
    if (mode === "closed") return;
    setAttachModeBoth("closed");
    if (mode === "keyboard") {
      setAttachSheetPresent(false);
      setAttachGalleryReady(false);
      keyboardVisibleRef.current = false;
      keyboardHeightRef.current = 0;
      setKeyboardPadding(0);
      promptInputRef.current?.blur();
      Keyboard.dismiss();
      return;
    }
    setAttachSheetInstant(false);
    if (attachSheetTimerRef.current)
      clearTimeout(attachSheetTimerRef.current);
    // Rede de segurança: o normal é o onClosed da folha tirar a
    // presença no mesmo frame em que ela desmonta.
    attachSheetTimerRef.current = setTimeout(
      () => setAttachSheetPresent(false),
      800,
    );
  }

  /** Clip sem teclado: a folha sobe animada empurrando o input, como
   * sempre. Arrastar pra cima preenche a tela por cima dele parado. */
  function openAttachSheet() {
    attachCameFromKeyboardRef.current = keyboardVisibleRef.current;
    attachRevealIntentRef.current = false;
    if (attachSheetTimerRef.current)
      clearTimeout(attachSheetTimerRef.current);
    setAttachSheetInstant(keyboardVisibleRef.current);
    setAttachSheetPresent(true);
    setAttachGalleryReady(true);
    setAttachModeBoth("sheet");
    if (keyboardVisibleRef.current) {
      // Teclado aberto sem folha atrás (flutuante): dispensa e o
      // padding sai no mesmo frame, input parado na troca.
      keyboardVisibleRef.current = false;
      keyboardHeightRef.current = 0;
      keyboardTopRef.current = 0;
      setKeyboardPadding(0);
    }
    promptInputRef.current?.blur();
    Keyboard.dismiss();
    void loadGalleryPhotos(true);
  }

  async function selectGalleryPhoto(photo: GalleryPhoto) {
    if (selectingPhotoId) return;
    setSelectingPhotoId(photo.id);
    try {
      const ext = photo.filename.split(".").pop()?.toLowerCase() ?? "";
      const mimeType =
        ext === "png"
          ? "image/png"
          : ext === "webp"
            ? "image/webp"
            : ext === "jpg" || ext === "jpeg"
              ? "image/jpeg"
              : null;
      if (!mimeType) {
        toast("Formato de foto não aceito", {
          description: "Escolha uma foto JPG, PNG ou WebP.",
          status: "error",
        });
        return;
      }
      const MediaLibrary = await import("expo-media-library/legacy");
      // No Android atual, asset.uri/localUri é o caminho bruto da
      // foto (file:///storage/...). A permissão da galeria libera a
      // leitura pelo MediaStore, não abrir esse caminho direto:
      // new File(uri).size e o FormData falham em produção mesmo
      // com a miniatura aparecendo. A URI content:// é a que o
      // sistema autoriza (inclusive no acesso limitado) e a rede
      // nativa do FormData lê por ela. No iOS, localUri continua.
      const uri =
        Platform.OS === "android"
          ? await MediaLibrary.getAssetContentUriAsync(photo.id)
          : ((await MediaLibrary.getAssetInfoAsync(photo.id)).localUri ??
            photo.uri);
      // Tamanho é só conferência antecipada do limite: se o
      // aparelho não informar (content:// pode não responder ao
      // getInfoAsync), não bloqueia a foto — o bucket impõe os
      // 25 MB no upload e o erro volta com a etapa.
      let size = 0;
      try {
        const FileSystem = await import("expo-file-system/legacy");
        const info = await FileSystem.getInfoAsync(uri);
        size = info.exists && !info.isDirectory ? info.size : 0;
      } catch {
        size = 0;
      }
      if (size > CHAT_PHOTO_MAX_BYTES) {
        toast("Foto muito grande", {
          description: "O limite é 25 MB por foto no chat.",
          status: "error",
        });
        return;
      }
      setPendingFile(null);
      setPendingPhoto({
        uri,
        mimeType,
        size,
        width: photo.width,
        height: photo.height,
      });
      closeAttachSheet();
      // Abre a tela própria da foto, com legenda embaixo; a
      // citação em andamento é preservada nela.
      setCaption("");
    } catch (e) {
      toast("Não foi possível ler a foto", {
        description:
          e instanceof Error ? e.message : "Tente outra foto da galeria.",
        status: "error",
      });
    } finally {
      setSelectingPhotoId(null);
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
    // Sem base64 (1.15.0): codificar a foto inteira em JS era a
    // demora entre tirar/escolher e a tela de legenda aparecer.
    // A bolha usa o uri local e o upload lê do disco nativamente.
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      quality: 0.8,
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
    if ((asset.fileSize ?? 0) > CHAT_PHOTO_MAX_BYTES) {
      toast("Foto muito grande", {
        description: "O limite é 25 MB por foto no chat.",
        status: "error",
      });
      return;
    }
    setCaption("");
    setPendingFile(null);
    setPendingPhoto({
      uri: asset.uri,
      mimeType,
      size: asset.fileSize ?? 0,
      width: asset.width,
      height: asset.height,
    });
  }

  async function pickFile() {
    let asset: {
      uri: string;
      name: string;
      mimeType?: string;
      size?: number;
    };
    try {
      const DocumentPicker = await import("expo-document-picker");
      // copyToCacheDirectory: o uri já aponta para uma cópia no
      // cache do app, válida enquanto o envio pendente vive (ele é
      // só de sessão). Não copiamos de novo com copyAsync: seria
      // reintroduzir o módulo legado no caminho que já falhou três
      // vezes no aparelho; o upload lê esse uri pela rede nativa.
      const result = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || result.assets.length === 0) return;
      asset = result.assets[0];
    } catch {
      toast("Não deu para escolher o arquivo", {
        description: "Tente de novo; se persistir, reinicie o app.",
        status: "error",
      });
      return;
    }
    const ext = chatFileExtension(asset.name);
    if (CHAT_FILE_BLOCKED_EXTENSIONS.includes(ext)) {
      toast("Tipo de arquivo não aceito", {
        description: "Executáveis e scripts não podem ser enviados no chat.",
        status: "error",
      });
      return;
    }
    if ((asset.size ?? 0) > CHAT_FILE_MAX_BYTES) {
      toast("Arquivo muito grande", {
        description: "O limite é 10 MB por arquivo no chat.",
        status: "error",
      });
      return;
    }
    setCaption("");
    setPendingPhoto(null);
    setPendingFile({
      uri: asset.uri,
      name: asset.name,
      mimeType:
        asset.mimeType ??
        (ext === "docx"
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/octet-stream"),
      size: asset.size ?? 0,
    });
  }

  /** Baixa o arquivo para o cache e abre (preview) ou compartilha. */
  async function openOrDownloadFile(
    message: ChatMessageDetailed,
    mode: "abrir" | "baixar",
  ) {
    if (!message.attachment_path || !message.file_name) return;
    try {
      const url = await signedChatFileUrl(message.attachment_path);
      if (!url) throw new Error("sem-url");
      const { File, Paths } = await import("expo-file-system");
      const Sharing = await import("expo-sharing");
      const safeName = message.file_name.replace(/[^\w. -]+/g, "_");
      const destination = new File(Paths.cache, safeName);
      const downloaded = await File.downloadFileAsync(url, destination, {
        idempotent: true,
      });
      if (mode === "abrir") {
        try {
          await File.preview(downloaded, {
            mimeType: message.file_mime_type ?? undefined,
            title: message.file_name,
          });
          return;
        } catch {
          // Sem app para abrir: cai para o share sheet.
        }
      }
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error("sem-share");
      }
      await Sharing.shareAsync(downloaded.uri, {
        mimeType: message.file_mime_type ?? undefined,
        dialogTitle: message.file_name,
      });
    } catch {
      toast(
        mode === "abrir"
          ? "Não deu para abrir o arquivo"
          : "Não deu para baixar o arquivo",
        {
          description: "Confira a conexão e tente de novo.",
          status: "error",
        },
      );
    }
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
      updateMessages((current) =>
        current.some((m) => m.id === complete.id)
          ? current
          : sortMessages([...current, complete]),
      );
      scrollToLatest();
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

  function goToQuoted(quotedId: string) {
    // Lista invertida: índice a partir da mensagem mais nova.
    const index = messagesRef.current.findIndex((m) => m.id === quotedId);
    if (index < 0) {
      toast("A mensagem original não está carregada aqui", {
        description: "Use “Mensagens anteriores” para carregá-la.",
        status: "info",
      });
      return;
    }
    listRef.current?.scrollToIndex({
      index: messagesRef.current.length - 1 - index,
      viewPosition: 0.5,
      animated: true,
    });
    setHighlightedId(quotedId);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightedId(null), 1800);
  }

  async function loadOlder() {
    if (!conversationId || loadingOlder || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const oldest = messages[0];
      const older = await fetchChatMessages(
        conversationId,
        200,
        {
          created_at: oldest.created_at,
          id: oldest.id,
        },
        clearedAtRef.current,
      );
      setHasOlder(older.length >= 200);
      updateMessages((current) => {
        const known = new Set(current.map((m) => m.id));
        return [...older.filter((m) => !known.has(m.id)), ...current];
      });
    } catch (e) {
      toast(traduzErroChat(e), { status: "error" });
    } finally {
      setLoadingOlder(false);
    }
  }

  /**
   * Perfil em tela própria (1.8.0, igual ao WhatsApp): cabeçalho da
   * conversa, foto na lista, menu "Ver perfil" e participantes do
   * grupo levam para /perfil/[id] (foto, nome, e-mail, papel, status).
   */
  function openProfilePage(person: ChatPerson) {
    Keyboard.dismiss();
    setProfileSheet(null);
    router.push(`/perfil/${person.id}`);
  }

  /**
   * Bottom sheet de perfil: só no toque em quem enviou a mensagem no
   * grupo (nome/foto na mensagem), como o Henrique pediu na 1.8.0.
   */
  function openProfile(person: ChatPerson) {
    Keyboard.dismiss();
    setProfileSheet({ kind: "person", person });
    void fetchChatPerson(person.id)
      .then((fresh) => {
        if (!fresh) return;
        peopleById.current.set(fresh.id, fresh);
        setProfileSheet((current) =>
          current?.kind === "person" && current.person.id === fresh.id
            ? { kind: "person", person: fresh }
            : current,
        );
      })
      .catch(() => {
        // Perfil abre com o que já está na tela; atualizar é bônus.
      });
  }

  function openGroupProfile() {
    Keyboard.dismiss();
    setProfileSheet(null);
    router.push("/perfil-grupo");
  }

  function messagePerson(person: ChatPerson) {
    setProfileSheet(null);
    if (
      selected?.kind === "direta" &&
      selected.person.id === person.id
    ) {
      return;
    }
    const summary =
      summaries.find(
        (item) =>
          item.kind === "direta" && item.otherPersonId === person.id,
      ) ?? null;
    void openConversation({ kind: "direta", person }, summary);
  }

  /**
   * Limpar conversa só para mim (0.30.0): marco cleared_at no
   * servidor, histórico some da minha tela/lista/cache e continua
   * para os outros. Mensagem nova depois do marco aparece normal.
   */
  async function onClearConversation() {
    if (!conversationId || !myId || clearingConversation) return;
    setClearingConversation(true);
    try {
      const clearedAt = await clearChatConversation(conversationId);
      clearedAtRef.current = clearedAt;
      updateMessages((current) =>
        current.filter(
          (m) => m.deliveryState || m.created_at > clearedAt,
        ),
      );
      setHasOlder(false);
      setUnreadDivider(null);
      setReplyingTo(null);
      setSummaries((current) =>
        current.map((summary) =>
          summary.conversationId === conversationId
            ? {
                ...summary,
                lastMessage:
                  summary.lastMessage &&
                  summary.lastMessage.created_at > clearedAt
                    ? summary.lastMessage
                    : null,
                unreadCount: 0,
                clearedAt,
              }
            : summary,
        ),
      );
      await clearChatConversationCache(myId, conversationId);
      setConfirmClearOpen(false);
      toast("Conversa limpa para você", {
        description:
          "As mensagens continuam para as outras pessoas. Novas mensagens aparecem aqui normalmente.",
        status: "success",
      });
    } catch (e) {
      toast(traduzErroChat(e), { status: "error" });
    } finally {
      setClearingConversation(false);
    }
  }

  const selectedLabel =
    selected?.kind === "equipe"
      ? (groupProfile?.name ?? "Equipe da clínica")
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
      {/* Lista sempre montada atrás da conversa (1.1.0): é ela que a
          conversa revela ao sair deslizando para a direita, como no
          WhatsApp — antes a troca por estado cortava a saída. */}
      <Animated.View key="lista" style={{ flex: 1 }}>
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
              color={colors.primary}
            />
            <Text className="font-medium text-primary">Voltar</Text>
          </Pressable>

          {listOffline ? (
            <Text
              className="px-5 pt-3 text-center text-[13px] leading-[18px]"
              style={{ color: colors.muted }}
            >
              Sem conexão — mostrando as conversas salvas neste aparelho.
            </Text>
          ) : null}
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
                    typingNames={
                      entry.summary
                        ? Object.values(
                            typingByConversation[
                              entry.summary.conversationId
                            ] ?? {},
                          ).map((user) => user.name)
                        : []
                    }
                    onPress={() =>
                      void openConversation(entry.target, entry.summary)
                    }
                    groupAvatarPath={groupProfile?.avatar_path ?? null}
                    onAvatarPress={() =>
                      entry.target.kind === "equipe"
                        ? openGroupProfile()
                        : entry.person
                          ? openProfilePage(entry.person)
                          : undefined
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
      </Animated.View>
      {selected !== null ? (
        <Animated.View
          key="conversa"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            // Absolute ignora o padding da SafeAreaView: o respiro da
            // barra de status/rodapé entra aqui, fundo cobrindo tudo.
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            backgroundColor: wa.bg,
          }}
          entering={
            pageDirection === "forward"
              ? pageEntering("forward", reducedMotion)
              : undefined
          }
          exiting={pageExiting(reducedMotion)}
        >
        <View
          ref={conversationRef}
          onLayout={(event) =>
            onConversationLayout(event.nativeEvent.layout.height)
          }
          style={{
            flex: 1,
            backgroundColor: wa.bg,
            paddingBottom: keyboardPadding,
          }}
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
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                selected.kind === "equipe"
                  ? "Ver perfil do grupo"
                  : `Ver perfil de ${selectedLabel}`
              }
              onPress={() =>
                selected.kind === "equipe"
                  ? openGroupProfile()
                  : openProfilePage(selected.person)
              }
              android_ripple={{ color: "transparent" }}
              style={{
                flex: 1,
                minWidth: 0,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
              }}
            >
              {selected.kind === "equipe" ? (
                groupProfile?.avatar_path ? (
                  <ProfileAvatar
                    name={selectedLabel}
                    avatarPath={groupProfile.avatar_path}
                    size={40}
                  />
                ) : (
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
                )
              ) : (
                <ProfileAvatar
                  name={selected.person.display_name}
                  avatarPath={selected.person.avatar_path}
                  size={40}
                />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                {selected.kind === "direta" &&
                selected.person.role === "desenvolvedor" ? (
                  <GradientName
                    name={selectedLabel}
                    className="text-[17px] font-semibold"
                  />
                ) : (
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
                )}
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 13, color: wa.muted }}
                >
                  {selectedSubtitle}
                </Text>
              </View>
            </Pressable>
            <Menu
              open={conversationMenuOpen}
              onOpenChange={setConversationMenuOpen}
              anchorRef={conversationMenuAnchor}
            >
              <View ref={conversationMenuAnchor} collapsable={false}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Opções da conversa"
                  onPress={() => setConversationMenuOpen(true)}
                  android_ripple={{ color: "transparent" }}
                  style={{
                    height: 40,
                    width: 40,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 20,
                  }}
                >
                  <MaterialSymbol
                    name="more_vert"
                    size={24}
                    color={wa.text}
                  />
                </Pressable>
              </View>
              <MenuContent align="end" width={240}>
                <MenuItem
                  icon={
                    <MaterialSymbol
                      name={selected.kind === "equipe" ? "groups_2" : "person"}
                      size={18}
                      color={colors.muted}
                    />
                  }
                  onSelect={() =>
                    selected.kind === "equipe"
                      ? openGroupProfile()
                      : openProfilePage(selected.person)
                  }
                >
                  {selected.kind === "equipe"
                    ? "Perfil do grupo"
                    : "Ver perfil"}
                </MenuItem>
                <MenuItem
                  destructive
                  icon={
                    <MaterialSymbol
                      name="delete_sweep"
                      size={18}
                      color={colors.destructive}
                    />
                  }
                  onSelect={() => setConfirmClearOpen(true)}
                >
                  Limpar conversa
                </MenuItem>
              </MenuContent>
            </Menu>
          </View>

          {chatOffline ? (
            <Text
              style={{
                paddingHorizontal: 16,
                paddingVertical: 6,
                textAlign: "center",
                fontSize: 12.5,
                color: wa.muted,
                backgroundColor: wa.header,
              }}
            >
              Sem conexão — mostrando as mensagens salvas neste aparelho.
            </Text>
          ) : null}
          <View style={{ flex: 1, minHeight: 0 }}>
            <ChatBackgroundPattern color={wa.pattern} />
          {loadingChat || error || messages.length === 0 ? (
            <ScrollView
              className="flex-1"
              style={{ flex: 1, minHeight: 0, backgroundColor: "transparent" }}
              contentContainerStyle={{
                paddingHorizontal: 12,
                paddingVertical: 12,
              }}
              keyboardShouldPersistTaps="handled"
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
              <>
                {/* Aviso de conversa protegida (estilo WhatsApp), só
                    enquanto vazia. Honesto: ainda NÃO há criptografia
                    de ponta a ponta — ela é futuro, não promessa atual. */}
                <View
                  style={{
                    alignSelf: "center",
                    maxWidth: 340,
                    marginTop: 24,
                    borderRadius: 16,
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    backgroundColor: wa.datePill,
                    shadowColor: "#000000",
                    shadowOpacity: 0.08,
                    shadowRadius: 2,
                    shadowOffset: { width: 0, height: 1 },
                    elevation: 1,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      marginBottom: 4,
                    }}
                  >
                    <MaterialSymbol
                      name="lock"
                      size={16}
                      color={wa.greenText}
                    />
                    <Text
                      style={{
                        fontSize: 13.5,
                        fontWeight: "700",
                        color: wa.text,
                      }}
                    >
                      Conversa protegida
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 13,
                      lineHeight: 18,
                      textAlign: "center",
                      color: wa.muted,
                    }}
                  >
                    {selected.kind === "equipe"
                      ? "Só a equipe participa e pode ver as mensagens. A criptografia de ponta a ponta chega em breve."
                      : "Só quem participa pode ver as mensagens. A criptografia de ponta a ponta chega em breve."}
                  </Text>
                </View>
                {openTypingUsers.length > 0 ? (
                  <TypingBubble
                    users={openTypingUsers}
                    showNames={selected.kind === "equipe"}
                    reducedMotion={reducedMotion}
                  />
                ) : null}
              </>
            ) : null}
            </ScrollView>
          ) : (
            <FlatList
              ref={listRef}
              inverted
              data={reversedMessages}
              keyExtractor={(message) => message.clientId ?? message.id}
              renderItem={renderMessage}
              ItemSeparatorComponent={renderMessageSeparator}
              style={{ flex: 1, minHeight: 0, backgroundColor: "transparent" }}
              contentContainerStyle={{
                paddingHorizontal: 12,
                paddingVertical: 12,
              }}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={20}
              maxToRenderPerBatch={10}
              windowSize={7}
              // Perto do fim, mensagem nova entra no lugar; lendo o
              // histórico, a posição fica ancorada (não puxa de volta).
              maintainVisibleContentPosition={{
                minIndexForVisible: 0,
                autoscrollToTopThreshold: 120,
              }}
              onScrollToIndexFailed={({ index }) => {
                // Bolha ainda não montada (virtualizada): aproxima e
                // tenta de novo quando ela existir.
                listRef.current?.scrollToOffset({
                  offset: index * 72,
                  animated: true,
                });
                setTimeout(
                  () =>
                    listRef.current?.scrollToIndex({
                      index,
                      viewPosition: 0.5,
                      animated: true,
                    }),
                  350,
                );
              }}
              ListHeaderComponent={
                openTypingUsers.length > 0 ? (
                  <TypingBubble
                    users={openTypingUsers}
                    showNames={selected.kind === "equipe"}
                    reducedMotion={reducedMotion}
                  />
                ) : undefined
              }
              ListFooterComponent={
                hasOlder ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="mb-3 self-center"
                    disabled={loadingOlder}
                    onPress={() => void loadOlder()}
                  >
                    {loadingOlder ? "Carregando…" : "Mensagens anteriores"}
                  </Button>
                ) : undefined
              }
            />
          )}
          </View>

          <View
            className="px-4 pt-1"
            onLayout={(event) => {
              composerHeightRef.current = event.nativeEvent.layout.height;
            }}
            style={{
              flexGrow: 0,
              flexShrink: 0,
              // Com a folha presente, o respiro abaixo do input é
              // o mesmo que ele tinha acima do teclado (folga de 8
              // + os 12 de sempre): o input não se move na troca.
              paddingBottom: attachSheetPresent ? 20 : 12,
              backgroundColor: wa.bg,
            }}
          >
            <ChatComposer
              ref={promptInputRef}
              draftKey={
                selected.kind === "equipe"
                  ? "equipe"
                  : `direta:${selected.person.id}`
              }
              onDraftChange={onDraftChange}
              onSend={(text) => onSend(text)}
              onFocus={onComposerFocus}
              disabled={loadingChat || Boolean(error) || !conversationId}
              quote={composerQuote}
              actions={composerActions}
              onAction={onComposerAction}
              clipActive={attachMode === "sheet"}
              onClipPress={onComposerClip}
              onCameraPress={onComposerCamera}
            />
          </View>
          <View
            style={{
              marginBottom: attachSheetPresent ? -insets.bottom : 0,
            }}
          >
              <BottomSheet
                embedded
                covered={attachMode === "keyboard"}
                embeddedMinHeight={Math.max(0, insets.bottom - 8)}
                disableAnimation={attachSheetInstant}
                bottomInset={insets.bottom}
                snapPoints={[
                  // Altura exata do teclado (descontando o encolhimento
                  // da janela no Expo Go): atrás dele, a folha ocupa o
                  // mesmo espaço; revelada, fica no lugar dele.
                  Math.max(
                    1,
                    insets.bottom + lastKeyboardHeight - keyboardShrink,
                  ),
                  // Arrastar pra cima preenche a tela por cima do
                  // input parado; só aí a galeria rola.
                  Math.max(
                    insets.bottom + lastKeyboardHeight + 160,
                    windowHeight - insets.top - 56,
                  ),
                ]}
                style={{
                  borderTopLeftRadius: 32,
                  borderTopRightRadius: 32,
                  borderBottomLeftRadius: 0,
                  borderBottomRightRadius: 0,
                  borderLeftWidth: 0,
                  borderRightWidth: 0,
                  overflow: "hidden",
                  backgroundColor: wa.header,
                }}
                open={attachMode !== "closed"}
                onClose={() => closeAttachSheet()}
                onDismissStart={() => {
                  // Arrastou pra baixo uma folha que veio do teclado:
                  // o teclado volta cobrindo ela, input parado.
                  if (attachCameFromKeyboardRef.current)
                    restoreKeyboardOverAttach();
                }}
                onClosed={() => {
                  if (attachModeRef.current === "closed") {
                    setAttachSheetPresent(false);
                    setAttachGalleryReady(false);
                  }
                }}
              >
                <AttachSheetContent
                  ready={attachGalleryReady}
                  photos={galleryPhotos}
                  loading={galleryLoading}
                  denied={galleryDenied}
                  selectingPhotoId={selectingPhotoId}
                  primaryColor={colors.primary}
                  textColor={wa.text}
                  mutedColor={wa.muted}
                  skeletonColor={wa.cardOther}
                  onDocument={onGalleryDocument}
                  onPermit={onGalleryPermit}
                  onSelect={onGallerySelect}
                  onEndReached={onGalleryEndReached}
                />
              </BottomSheet>
          </View>
        </View>
        </Animated.View>
      ) : null}
      {/* Tela própria de foto/documento (1.14.0): selecionar não
          vira attachment no input. Abre esta tela, com a legenda
          embaixo e a citação em andamento preservada. */}
      {pendingPhoto || pendingFile ? (
        <View
          style={{
            // Mesma janela da conversa (1.14.2): Modal era janela
            // separada com adjustResize proprio, entao a altura do
            // teclado contava duas vezes e os eventos/medicao da
            // conversa nao valiam pra legenda. Absolute em tela
            // cheia reaproveita o mesmo keyboardPadding, sem
            // previsao no foco e sem animacao em etapas.
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 50,
            elevation: 50,
            backgroundColor: wa.bg,
            paddingTop: insets.top,
            paddingBottom: insets.bottom + 12 + keyboardPadding,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 12,
              paddingVertical: 8,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancelar envio"
              onPress={() => {
                setPendingPhoto(null);
                setPendingFile(null);
                setCaption("");
              }}
              android_ripple={{ color: "transparent" }}
              style={{
                height: 44,
                width: 44,
                borderRadius: 22,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: wa.header,
              }}
            >
              <MaterialSymbol name="close" size={24} color={wa.text} />
            </Pressable>
            {/* <Text
              style={{ fontSize: 17, fontWeight: "700", color: wa.text }}
            >
              {pendingPhoto ? "Enviar foto" : "Enviar documento"}
            </Text> */}
          </View>

          <View
            style={{
              flex: 1,
              minHeight: 0,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 20,
            }}
          >
            {pendingPhoto ? (
              <Image
                source={{ uri: pendingPhoto.uri }}
                accessibilityLabel="Foto escolhida para enviar"
                resizeMode="contain"
                style={{
                  position: "absolute",
                  top: 0,
                  left: 20,
                  right: 20,
                  bottom: 0,
                }}
              />
            ) : pendingFile ? (
              <View
                style={{
                  width: "100%",
                  maxWidth: 420,
                  borderRadius: 24,
                  padding: 24,
                  alignItems: "center",
                  gap: 10,
                  backgroundColor: wa.header,
                }}
              >
                <View
                  style={{
                    height: 72,
                    width: 72,
                    borderRadius: 36,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: colors.primarySoft,
                  }}
                >
                  <MaterialSymbol
                    name="description"
                    size={36}
                    color={colors.primary}
                  />
                </View>
                <Text
                  numberOfLines={2}
                  style={{
                    textAlign: "center",
                    fontSize: 16,
                    fontWeight: "700",
                    color: wa.text,
                  }}
                >
                  {pendingFile.name}
                </Text>
                <Text style={{ fontSize: 13, color: wa.muted }}>
                  {pendingFile.size > 0
                    ? `${(pendingFile.size / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`
                    : "Documento"}
                </Text>
              </View>
            ) : null}
          </View>

          {replyingTo ? (
            <View
              style={{
                flexDirection: "row",
                marginHorizontal: 16,
                marginBottom: 8,
                borderRadius: 16,
                overflow: "hidden",
                backgroundColor: scheme === "dark" ? "#182229" : "#F0F2F5",
              }}
            >
              <View
                style={{
                  width: 4,
                  alignSelf: "stretch",
                  backgroundColor: wa.green,
                }}
              />
              <View
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingLeft: 10,
                  paddingVertical: 7,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 13.5,
                    fontWeight: "700",
                    color:
                      replyingTo.sender_id === myId
                        ? wa.greenText
                        : nameColor(replyingTo.sender_id, scheme),
                  }}
                >
                  {replyingTo.sender_id === myId
                    ? "Você"
                    : firstName(replyingTo.senderName)}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 13.5, color: wa.muted }}
                >
                  {replyingTo.body ??
                    replyingTo.file_name ??
                    (replyingTo.attachment_path ? "Foto" : "")}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancelar citação"
                onPress={() => setReplyingTo(null)}
                android_ripple={{ color: "transparent" }}
                style={{
                  height: 36,
                  width: 36,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <MaterialSymbol name="close" size={18} color={wa.muted} />
              </Pressable>
            </View>
          ) : null}

          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              gap: 8,
              paddingHorizontal: 16,
            }}
          >
            <View
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 56,
                borderRadius: 28,
                paddingHorizontal: 18,
                justifyContent: "center",
                backgroundColor: colors.surface,
              }}
            >
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Adicionar legenda"
                accessibilityLabel="Legenda"
                placeholderTextColor={colors.muted}
                cursorColor={colors.foreground}
                selectionColor={colors.foreground}
                maxLength={5000}
                multiline
                style={{
                  fontSize: 16,
                  lineHeight: 20,
                  maxHeight: 120,
                  paddingTop: 18,
                  paddingBottom: 18,
                  color: colors.foreground,
                  textAlignVertical: "top",
                  includeFontPadding: false,
                }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                pendingPhoto ? "Enviar foto" : "Enviar documento"
              }
              onPress={() =>
                onSend(caption, pendingPhoto, pendingFile)
              }
              android_ripple={{ color: "transparent" }}
              style={{
                height: 56,
                width: 56,
                borderRadius: 28,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.primary,
              }}
            >
              <MaterialSymbol
                name="send"
                size={28}
                color={colors.onPrimary}
              />
            </Pressable>
          </View>
        </View>
      ) : null}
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
      {/* Bottom sheet de perfil (só toque em quem enviou a mensagem
          no grupo, 1.8.0). Sem e-mail aqui: ele aparece na tela
          própria de perfil. O grupo tem tela própria (1.11.0). */}
      <BottomSheet
        open={profileSheet !== null}
        onClose={() => setProfileSheet(null)}
        accessibilityLabel="Perfil"
        labels={{ close: "Fechar", handle: "Alça da folha" }}
      >
        {profileSheet?.kind === "person" ? (
          <>
            <BottomSheetHeader title="Perfil" />
            <BottomSheetScrollView contentContainerClassName="px-5 pb-10">
              <View className="items-center gap-2">
                <ProfileAvatar
                  name={profileSheet.person.display_name}
                  avatarPath={profileSheet.person.avatar_path}
                  size={96}
                />
                {profileSheet.person.role === "desenvolvedor" ? (
                  <GradientName
                    name={profileSheet.person.display_name}
                    className="text-center text-2xl font-bold"
                  />
                ) : (
                  <Text className="text-center text-2xl font-bold text-foreground">
                    {profileSheet.person.display_name}
                  </Text>
                )}
                <Text className="text-center text-sm text-muted">
                  {roleLabel(profileSheet.person.role)}
                  {" · "}
                  {profileSheet.person.status === "ativo"
                    ? "Ativa"
                    : "Inativa"}
                  {profileSheet.person.id === myId ? " · Você" : ""}
                </Text>
              </View>
              {profileSheet.person.id !== myId ? (
                <View className="mt-6 items-center">
                  <Pressable
                    onPress={() => messagePerson(profileSheet.person)}
                    accessibilityRole="button"
                    accessibilityLabel="Mensagem"
                    className="items-center gap-1.5"
                  >
                    <View
                      className="h-14 w-14 items-center justify-center rounded-full"
                      style={{ backgroundColor: colors.primarySoft }}
                    >
                      <MaterialSymbol
                        name="send"
                        size={26}
                        color={colors.primary}
                      />
                    </View>
                    <Text className="text-sm text-foreground">Mensagem</Text>
                  </Pressable>
                </View>
              ) : null}
            </BottomSheetScrollView>
          </>
        ) : null}
      </BottomSheet>

      {/* Limpar conversa: confirmação honesta, só para mim. */}
      <BottomSheet
        open={confirmClearOpen}
        onClose={() => {
          if (!clearingConversation) setConfirmClearOpen(false);
        }}
        accessibilityLabel="Limpar conversa"
        labels={{ close: "Fechar", handle: "Alça da folha" }}
      >
        <BottomSheetHeader
          title="Limpar esta conversa?"
          description="O histórico some só para você, em qualquer aparelho. As mensagens continuam para as outras pessoas, e as novas aparecem aqui normalmente."
        />
        <BottomSheetScrollView contentContainerClassName="px-5 pb-10">
          <View className="gap-3">
            <Button
              size="lg"
              variant="destructive"
              className="w-full"
              disabled={clearingConversation || !conversationId}
              onPress={() => void onClearConversation()}
            >
              {clearingConversation ? "Limpando…" : "Limpar para mim"}
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full"
              disabled={clearingConversation}
              onPress={() => setConfirmClearOpen(false)}
            >
              Cancelar
            </Button>
          </View>
        </BottomSheetScrollView>
      </BottomSheet>
    </SafeAreaView>
  );
}

type TickState = "none" | "pending" | "failed" | "done" | "delivered" | "read";

/**
 * Ticks da minha mensagem: relógio enquanto o envio otimista espera
 * o servidor, aviso quando falhou; sem nenhum outro participante, só
 * enviada (done); com participantes, entregue (done_all cinza — o
 * padrão do WhatsApp) e azul só quando todos os outros leram até ela.
 */
/**
 * Célula skeleton da galeria do clip (1.15.5): exatamente o mesmo
 * lugar e tamanho da foto (25% da grade, respiro de 2, quadrada,
 * raio 6), pra grade não pular quando as fotos chegam.
 */
function GallerySkeletonCell({ color }: { color: string }) {
  return (
    <View style={{ width: "25%", padding: 2 }}>
      <View
        style={{
          width: "100%",
          aspectRatio: 1,
          borderRadius: 6,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

/**
 * Miniatura da galeria (1.18.0): memo + expo-image com cache (decode
 * no tamanho da célula pelo Glide, recyclingKey pelo id do asset pra
 * célula reaproveitada não piscar foto errada). O skeleton é o fundo
 * da célula, no mesmo lugar/tamanho: a foto aparece por cima quando
 * decodifica, sem buraco branco nem salto. Falhando, ícone no lugar.
 */
const GalleryThumb = memo(function GalleryThumb({
  photo,
  skeletonColor,
  mutedColor,
  selecting,
  onPress,
}: {
  photo: GalleryPhoto;
  skeletonColor: string;
  mutedColor: string;
  selecting: boolean;
  onPress: (photo: GalleryPhoto) => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Enviar foto ${photo.filename}`}
      onPress={() => onPress(photo)}
      style={{ width: "25%", padding: 2 }}
    >
      <View
        style={{
          width: "100%",
          aspectRatio: 1,
          borderRadius: 6,
          overflow: "hidden",
          backgroundColor: skeletonColor,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {failed ? (
          <MaterialSymbol name="image" size={22} color={mutedColor} />
        ) : (
          <ExpoImage
            source={{ uri: photo.uri, cacheKey: photo.id }}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={photo.id}
            transition={0}
            onError={() => setFailed(true)}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              opacity: selecting ? 0.45 : 1,
            }}
          />
        )}
      </View>
    </Pressable>
  );
});

/**
 * Conteúdo da folha do clip (1.18.0), memoizado e com a grade
 * virtualizada: antes era ScrollView + map de todas as fotos já
 * carregadas — rolar muito somava centenas de miniaturas montadas e
 * o desempenho caía. Agora só as perto da tela montam (4 colunas,
 * célula quadrada de tamanho fixo com getItemLayout), a paginação é
 * o onEndReached da lista e página nova não redesenha a conversa.
 * Cache da primeira página, skeletons e aquecimento ficam como
 * estavam (1.15.5) — não eram o problema.
 */
const AttachSheetContent = memo(function AttachSheetContent({
  ready,
  photos,
  loading,
  denied,
  selectingPhotoId,
  primaryColor,
  textColor,
  mutedColor,
  skeletonColor,
  onDocument,
  onPermit,
  onSelect,
  onEndReached,
}: {
  /** Grade liberada (atrás do teclado, monta depois que ele assenta). */
  ready: boolean;
  photos: GalleryPhoto[];
  loading: boolean;
  denied: boolean;
  selectingPhotoId: string | null;
  primaryColor: string;
  textColor: string;
  mutedColor: string;
  skeletonColor: string;
  onDocument: () => void;
  onPermit: () => void;
  onSelect: (photo: GalleryPhoto) => void;
  onEndReached: () => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  // Célula de 25% da grade (padding 2 da lista): linha quadrada.
  const rowHeight = (windowWidth - 4) / 4;
  const renderThumb = useCallback(
    ({ item }: { item: GalleryPhoto }) => (
      <GalleryThumb
        photo={item}
        skeletonColor={skeletonColor}
        mutedColor={mutedColor}
        selecting={selectingPhotoId === item.id}
        onPress={onSelect}
      />
    ),
    [mutedColor, onSelect, selectingPhotoId, skeletonColor],
  );
  return (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 18,
          paddingHorizontal: 18,
          paddingTop: 14,
          paddingBottom: 10,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Enviar documento"
          onPress={onDocument}
          style={{ alignItems: "center", gap: 5 }}
        >
          <View
            style={{
              height: 54,
              width: 54,
              borderRadius: 27,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: primaryColor,
            }}
          >
            <MaterialSymbol name="description" size={26} color="#FFFFFF" />
          </View>
          <Text style={{ fontSize: 12.5, color: textColor }}>Documento</Text>
        </Pressable>
      </View>
      {denied ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            paddingHorizontal: 28,
          }}
        >
          <Text
            style={{
              textAlign: "center",
              fontSize: 14,
              lineHeight: 20,
              color: mutedColor,
            }}
          >
            Sem acesso às fotos do aparelho. Libere a permissão para
            escolher uma foto aqui.
          </Text>
          <Button size="md" className="mx-auto mt-5" onPress={onPermit}>
            Permitir acesso
          </Button>
          {/* Botão "Escolher foto pelo sistema" comentado pelo
              Henrique na folha dele — fica comentado. */}
        </View>
      ) : !ready || (loading && photos.length === 0) ? (
        <View accessibilityLabel="Carregando fotos" style={{ flex: 1, padding: 2 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {Array.from({ length: 24 }, (_, i) => (
              <GallerySkeletonCell key={i} color={skeletonColor} />
            ))}
          </View>
        </View>
      ) : photos.length === 0 ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 28,
          }}
        >
          <Text
            style={{ textAlign: "center", fontSize: 14, color: mutedColor }}
          >
            Nenhuma foto neste aparelho ainda.
          </Text>
        </View>
      ) : (
        <BottomSheetFlatList
          data={photos}
          keyExtractor={(photo) => photo.id}
          renderItem={renderThumb}
          numColumns={4}
          getItemLayout={(_data, index) => ({
            length: rowHeight,
            offset: rowHeight * index + 2,
            index,
          })}
          initialNumToRender={24}
          maxToRenderPerBatch={16}
          windowSize={5}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.6}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 2 }}
          ListFooterComponent={
            loading ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {Array.from({ length: 8 }, (_, i) => (
                  <GallerySkeletonCell key={`mais-${i}`} color={skeletonColor} />
                ))}
              </View>
            ) : undefined
          }
        />
      )}
    </>
  );
});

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
  const { colors, scheme } = useAppTheme();
  if (state === "none") return null;
  return (
    <MaterialSymbol
      name={
        state === "pending"
          ? "schedule"
          : state === "failed"
            ? "warning"
            : state === "done"
              ? "done"
              : "done_all"
      }
      size={size}
      color={
        state === "read"
          ? WA[scheme].tickBlue
          : state === "failed"
            ? colors.destructive
            : mutedColor
      }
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
  prefixGradient: boolean;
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
      prefixGradient: false,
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
  const prefixGradient = Boolean(prefix) && last.senderRole === "desenvolvedor";
  const ticks = mine
    ? tickState(entry.summary?.participantsReadAt ?? {}, myId, last.created_at)
    : "none";
  if (last.deleted_at) {
    return { icon: "block", prefix, prefixGradient, text: "Mensagem apagada", italic: true, ticks: "none" };
  }
  const card = bookingCardFromMessage(last);
  if (card) {
    const day = dayKeyOf(new Date(card.startsAt));
    return {
      icon: "event_available",
      prefix,
      prefixGradient,
      text:
        `Reserva: ${card.roomName} · ${formatWeekdayShort(day)} ` +
        `${formatDayMonth(day)} ${formatTimeRange(card.startsAt, card.endsAt)}`,
      italic: false,
      ticks,
    };
  }
  if (last.file_name) {
    return {
      icon: "attach_file",
      prefix,
      prefixGradient,
      text: last.body ? `${last.file_name} · ${last.body}` : last.file_name,
      italic: false,
      ticks,
    };
  }
  if (last.attachment_path) {
    return {
      icon: "photo_camera",
      prefix,
      prefixGradient,
      text: last.body ? `Foto · ${last.body}` : "Foto",
      italic: false,
      ticks,
    };
  }
  return {
    icon: null,
    prefix,
    prefixGradient,
    text: last.body ?? "Mensagem",
    italic: false,
    ticks,
  };
}

/** "Ana está digitando..." / "Ana e Bia estão digitando..." (lista). */
function typingLabel(names: string[], group: boolean): string {
  const firsts = names.map(firstName);
  if (!group) return "digitando...";
  if (firsts.length === 1) return `${firsts[0]} está digitando...`;
  if (firsts.length === 2)
    return `${firsts[0]} e ${firsts[1]} estão digitando...`;
  return `${firsts[0]} e outras estão digitando...`;
}

/** Linha da lista de conversas: avatar, nome, prévia, horário e não lidas. */
function ConversationListRow({
  entry,
  myId,
  typingNames,
  groupAvatarPath,
  onPress,
  onAvatarPress,
}: {
  entry: ListEntry;
  myId: string | undefined;
  typingNames: string[];
  groupAvatarPath: string | null;
  onPress: () => void;
  onAvatarPress: () => void;
}) {
  const { colors, scheme } = useAppTheme();
  const wa = WA[scheme];
  const unread = entry.summary?.unreadCount ?? 0;
  const last = entry.summary?.lastMessage;
  const preview = previewOf(entry, myId);
  const typing =
    typingNames.length > 0
      ? typingLabel(typingNames, entry.target.kind === "equipe")
      : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        `${entry.title}. ${typing ?? `${preview.prefix}${preview.text}`}` +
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          entry.target.kind === "equipe"
            ? "Ver perfil do grupo"
            : `Ver perfil de ${entry.title}`
        }
        onPress={onAvatarPress}
        android_ripple={{ color: "transparent" }}
        hitSlop={6}
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      >
        {entry.target.kind === "equipe" && groupAvatarPath ? (
          <ProfileAvatar
            name={entry.title}
            avatarPath={groupAvatarPath}
            size={52}
          />
        ) : entry.target.kind === "equipe" ? (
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
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          {entry.person?.role === "desenvolvedor" ? (
            <GradientName
              name={entry.title}
              className={`flex-1 text-[17px] ${unread > 0 ? "font-bold" : "font-semibold"}`}
            />
          ) : (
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
          )}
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
          {typing ? null : (
            <Ticks state={preview.ticks} mutedColor={colors.muted} />
          )}
          {!typing && preview.prefix ? (
            preview.prefixGradient ? (
              <GradientName
                name={preview.prefix.replace(/: $/, "")}
                suffix=": "
                className="text-[14.5px]"
              />
            ) : (
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 14.5,
                  color: unread > 0 ? colors.foreground : colors.muted,
                }}
              >
                {preview.prefix}
              </Text>
            )
          ) : null}
          {!typing && preview.icon ? (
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
              fontWeight: !typing && unread > 0 ? "600" : "400",
              fontStyle: typing || preview.italic ? "italic" : "normal",
              color: typing
                ? wa.green
                : unread > 0
                  ? colors.foreground
                  : colors.muted,
            }}
          >
            {typing ?? preview.text}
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

/**
 * Transição de página do chat (0.27.0, saída na 1.1.0): entrar numa
 * conversa empurra da direita por cima da lista; voltar desliza a
 * conversa de volta para a direita, revelando a lista atrás — mesmo
 * vocabulário da agenda. Reduced motion vira fade curto. A lista fica
 * montada atrás (sem reescrever a navegação) para a saída ter o que
 * revelar; sem isso a conversa sumia num corte seco.
 */
function pageEntering(direction: "forward" | "back", reducedMotion: boolean) {
  if (reducedMotion) return FadeIn.duration(120);
  return direction === "forward"
    ? SlideInRight.duration(300)
    : SlideInLeft.duration(300);
}

function pageExiting(reducedMotion: boolean) {
  if (reducedMotion) return FadeOut.duration(120);
  return SlideOutRight.duration(300);
}

/** Pílula central de não lidas ao abrir, como na foto do WhatsApp. */
function UnreadPill({ count }: { count: number }) {
  const { scheme } = useAppTheme();
  const wa = WA[scheme];
  return (
    <View
      accessibilityLabel={`${count} ${count === 1 ? "mensagem não lida" : "mensagens não lidas"}`}
      style={{
        alignSelf: "center",
        marginVertical: 12,
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: wa.unreadPill,
        shadowColor: "#000000",
        shadowOpacity: 0.08,
        shadowRadius: 1,
        shadowOffset: { width: 0, height: 1 },
        elevation: 1,
      }}
    >
      <Text style={{ fontSize: 12.5, fontWeight: "500", color: wa.muted }}>
        {count === 1 ? "Mensagem não lida: 1" : `Mensagens não lidas: ${count}`}
      </Text>
    </View>
  );
}

/**
 * Fundo da conversa com padrão de rabiscos bem sutil, desenhado aqui
 * (círculos, arcos e traços próprios — não é o papel de parede do
 * WhatsApp). Fixo atrás da rolagem, claro e escuro pela cor do tema.
 */
const ChatBackgroundPattern = memo(function ChatBackgroundPattern({
  color,
}: {
  color: string;
}) {
  const tiles = [];
  const tile = 120;
  for (let row = 0; row < 9; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const x = col * tile + (row % 2 === 0 ? 0 : tile / 2);
      const y = row * tile;
      tiles.push(
        <Fragment key={`${row}-${col}`}>
          <Circle cx={x + 26} cy={y + 30} r={11} stroke={color} strokeWidth={1.6} fill="none" />
          <Path d={`M ${x + 62} ${y + 18} q 10 12 0 24 q -10 -12 0 -24`} stroke={color} strokeWidth={1.6} fill="none" />
          <Path d={`M ${x + 18} ${y + 78} l 22 0 l -6 14 l -10 0 z`} stroke={color} strokeWidth={1.6} fill="none" />
          <Circle cx={x + 88} cy={y + 86} r={4} fill={color} />
          <Path d={`M ${x + 52} ${y + 104} q 8 -10 16 0`} stroke={color} strokeWidth={1.6} fill="none" />
        </Fragment>,
      );
    }
  }
  return (
    <Svg
      pointerEvents="none"
      width="100%"
      height="100%"
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
    >
      {tiles}
    </Svg>
  );
});

/**
 * Caudinha triangular do primeiro balão da sequência (foto de
 * referência): SVG pequeno encostado no canto superior do lado de
 * quem enviou, na mesma cor do balão.
 */
function BubbleTail({ mine, color }: { mine: boolean; color: string }) {
  return (
    <Svg
      pointerEvents="none"
      width={12}
      height={14}
      style={{
        position: "absolute",
        top: 0,
        ...(mine ? { right: -8 } : { left: -8 }),
      }}
    >
      <Path
        d={
          mine
            ? "M 0 0 L 12 0 C 8 2, 4 7, 0 14 Z"
            : "M 12 0 L 0 0 C 4 2, 8 7, 12 14 Z"
        }
        fill={color}
      />
    </Svg>
  );
}

/** Pílula central de data entre dias diferentes na conversa. */
function DateSeparator({ day }: { day: DayKey }) {
  const { scheme } = useAppTheme();
  const wa = WA[scheme];
  return (
    <View
      style={{
        alignSelf: "center",
        marginVertical: 12,
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 999,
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
 * Sem animação de entrada nas bolhas (1.16.0): a entrada suave fazia
 * a bolha nova nascer invisível por ~240 ms e o layout animado
 * redesenhava a lista a cada envio. Enviar/receber agora é seco,
 * igual ao WhatsApp; só a bolha de "digitando" anima.
 */

function typingEntering(reducedMotion: boolean) {
  if (reducedMotion) return FadeIn.duration(120);
  return () => {
    "worklet";
    return {
      initialValues: {
        opacity: 0,
        transform: [{ translateY: 10 }, { scale: 0.95 }],
      },
      animations: {
        opacity: withTiming(1, {
          duration: 220,
          easing: Easing.out(Easing.cubic),
        }),
        transform: [
          {
            translateY: withSpring(0, {
              stiffness: 340,
              damping: 26,
              mass: 0.8,
            }),
          },
          {
            scale: withSpring(1, { stiffness: 340, damping: 26, mass: 0.8 }),
          },
        ],
      },
    };
  };
}

function typingExiting(reducedMotion: boolean) {
  if (reducedMotion) return FadeOut.duration(100);
  return () => {
    "worklet";
    return {
      initialValues: {
        opacity: 1,
        transform: [{ translateY: 0 }, { scale: 1 }],
      },
      animations: {
        opacity: withTiming(0, { duration: 160 }),
        transform: [
          { translateY: withTiming(6, { duration: 160 }) },
          { scale: withTiming(0.96, { duration: 160 }) },
        ],
      },
    };
  };
}

const ROW_GLIDE = LinearTransition.springify()
  .stiffness(320)
  .damping(30)
  .mass(0.8);

/**
 * Bolha de "digitando" (pedido do Henrique): sobe no fluxo da
 * conversa, do lado de quem recebe, com o Loader do BeUI na variante
 * dots — sem texto no cabeçalho. No grupo, o nome de quem digita vai
 * pequeno acima dos dots; uma bolha só mesmo com várias pessoas.
 * (O AGENTS.md pede Loader spinner no geral; aqui o dots é pedido
 * explícito dele para esta bolha.)
 */
function TypingBubble({
  users,
  showNames,
  reducedMotion,
}: {
  users: { id: string; name: string; role?: string }[];
  showNames: boolean;
  reducedMotion: boolean;
}) {
  const names = users.map((user) => user.name);
  const { scheme } = useAppTheme();
  const wa = WA[scheme];
  const label =
    names.length === 1
      ? `${firstName(names[0])} está digitando`
      : `${names.map(firstName).join(", ")} estão digitando`;
  return (
    <Animated.View
      entering={typingEntering(reducedMotion)}
      exiting={typingExiting(reducedMotion)}
      layout={reducedMotion ? undefined : ROW_GLIDE}
      accessibilityLabel={label}
      style={{
        alignSelf: "flex-start",
        marginTop: 10,
        minWidth: 64,
        paddingHorizontal: 14,
        paddingVertical: 14,
        borderRadius: 20,
        borderTopLeftRadius: 2,
        backgroundColor: wa.other,
        shadowColor: "#000000",
        shadowOpacity: 0.08,
        shadowRadius: 1,
        shadowOffset: { width: 0, height: 1 },
        elevation: 1,
      }}
    >
      <BubbleTail mine={false} color={wa.other} />
      {showNames ? (
        <Text
          numberOfLines={1}
          style={{
            fontSize: 12.5,
            fontWeight: "700",
            marginBottom: 10,
            color: wa.muted,
          }}
        >
          {users.map((user, index) =>
            user.role === "desenvolvedor" ? (
              <Text key={user.id}>
                {index > 0 ? ", " : ""}
                <GradientName
                  name={firstName(user.name)}
                  className="text-[12.5px] font-bold"
                />
              </Text>
            ) : (
              <Text key={user.id} style={{ color: nameColor(user.id, scheme) }}>
                {index > 0 ? ", " : ""}
                {firstName(user.name)}
              </Text>
            ),
          )}
        </Text>
      ) : null}
      <Loader variant="dots" size={24} color={wa.muted} label={label} />
    </Animated.View>
  );
}

function formatFileSize(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
function fileIcon(name: string): MaterialSymbolName {
  const ext = chatFileExtension(name);
  if (ext === "pdf") return "picture_as_pdf";
  if (["xls", "xlsx", "csv", "ods"].includes(ext)) return "table_chart";
  if (["ppt", "pptx", "odp"].includes(ext)) return "slideshow";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "folder_zip";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "image";
  return "description";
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
const ChatMessageRow = memo(function ChatMessageRow({
  message,
  mine,
  myId,
  showSenderName,
  firstInRun,
  ticks,
  highlighted,
  onSenderPress,
  onCopy,
  onReply,
  onDelete,
  onQuotePress,
  onPhotoPress,
  onRetry,
  onDiscard,
  onOpenFile,
  onDownloadFile,
}: {
  message: ChatMessageDetailed;
  mine: boolean;
  myId: string | undefined;
  showSenderName: boolean;
  firstInRun: boolean;
  /** Tick já calculado: primitivo, para o memo não redesenhar à toa. */
  ticks: TickState;
  highlighted: boolean;
  onSenderPress: (message: ChatMessageDetailed) => void;
  onCopy: (message: ChatMessageDetailed) => void;
  onReply: (message: ChatMessageDetailed) => void;
  onDelete: (message: ChatMessageDetailed) => void;
  onQuotePress: (quotedId: string) => void;
  onPhotoPress: (url: string) => void;
  onRetry: (message: ChatMessageDetailed) => void;
  onDiscard: (message: ChatMessageDetailed) => void;
  onOpenFile: (message: ChatMessageDetailed) => void;
  onDownloadFile: (message: ChatMessageDetailed) => void;
}) {
  const { colors, scheme } = useAppTheme();
  const wa = WA[scheme];
  const { width: windowWidth } = useWindowDimensions();
  const [menuOpen, setMenuOpen] = useState(false);
  const anchorRef = useRef<ViewInstance>(null);
  const deleted = Boolean(message.deleted_at);
  const quoted = message.quoted;
  const bookingCard = deleted ? null : bookingCardFromMessage(message);
  const hasFile = !deleted && Boolean(message.file_name);
  const hasPhoto =
    !deleted &&
    !hasFile &&
    Boolean(message.attachment_path || message.localPhotoUri);
  const pending = message.deliveryState === "enviando";
  const failed = message.deliveryState === "falhou";
  const photoOnly = hasPhoto && !message.body && !quoted && !showSenderName;
  // Horário/ticks como na foto: ao lado do texto em mensagem curta
  // (e na legenda da foto); canto inferior direito nas longas.
  const inlineMeta =
    !photoOnly &&
    !bookingCard &&
    Boolean(message.body) &&
    (hasPhoto ||
      (!quoted &&
        !showSenderName &&
        !message.body!.includes("\n") &&
        message.body!.length <= 42));

  // Área útil da conversa: tela menos o respiro lateral (12 + 12).
  const maxBubbleWidth = Math.floor((windowWidth - 24) * 0.82);
  const cardBubbleWidth = Math.min(320, maxBubbleWidth);
  const photoWidth = Math.min(280, maxBubbleWidth - 8);
  const fixedBubbleWidth = bookingCard
    ? cardBubbleWidth
    : hasPhoto
      ? photoWidth + 8
      : hasFile
        ? Math.min(300, maxBubbleWidth)
        : undefined;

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
  const reply = () => onReply(message);
  const swipe = Gesture.Pan()
    .enabled(!deleted && !message.deliveryState)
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
      style={{
        // Respiro entre bolhas é o ItemSeparatorComponent da lista
        // (1.17.0); aqui nenhuma margem vertical, pra não somar.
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
                    : failed
                      ? "Mensagem não enviada. Toque para tentar de novo"
                      : pending
                        ? "Enviando"
                        : "Segure para copiar, citar ou deletar"
                }
                accessibilityActions={
                  deleted || message.deliveryState
                    ? undefined
                    : [{ name: "reply", label: "Citar" }]
                }
                onAccessibilityAction={(event) => {
                  if (event.nativeEvent.actionName === "reply") onReply(message);
                }}
                onPress={failed ? () => onRetry(message) : undefined}
                delayLongPress={250}
                onLongPress={
                  deleted || pending ? undefined : () => setMenuOpen(true)
                }
                style={{
                  alignSelf: mine ? "flex-end" : "flex-start",
                  width: fixedBubbleWidth ? "100%" : undefined,
                  maxWidth: maxBubbleWidth,
                  minWidth: 120,
                  backgroundColor: mine ? wa.mine : wa.other,
                  borderRadius: 20,
                  // Cantinho do primeiro balão da sequência, no lado
                  // de quem enviou, como a "caudinha" do WhatsApp.
                  borderTopRightRadius: mine && firstInRun ? 2 : 20,
                  borderTopLeftRadius: !mine && firstInRun ? 2 : 20,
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
                {firstInRun ? (
                  <BubbleTail
                    mine={mine}
                    color={mine ? wa.mine : wa.other}
                  />
                ) : null}
                {showSenderName ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Ver perfil de ${message.senderName}`}
                    onPress={() => onSenderPress(message)}
                    android_ripple={{ color: "transparent" }}
                    hitSlop={4}
                    style={{
                      alignSelf: "flex-start",
                      marginBottom: 2,
                      marginHorizontal: hasPhoto || bookingCard ? 4 : 0,
                    }}
                  >
                    {message.senderRole === "desenvolvedor" ? (
                      <GradientName
                        name={message.senderName}
                        className="text-[13px] font-bold"
                      />
                    ) : (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
                          color: nameColor(message.sender_id, scheme),
                        }}
                      >
                        {message.senderName}
                      </Text>
                    )}
                  </Pressable>
                ) : null}
                {quoted ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Citação de ${quoted.senderName}. Toque para ir à mensagem original`}
                    onPress={() => onQuotePress(quoted.id)}
                    delayLongPress={250}
                    onLongPress={
                      deleted ? undefined : () => setMenuOpen(true)
                    }
                    style={{
                      borderLeftWidth: 4,
                      borderLeftColor:
                        quoted.sender_id === myId
                          ? wa.greenText
                          : nameColor(quoted.sender_id, scheme),
                      backgroundColor: mine ? wa.quoteMine : wa.quoteOther,
                      borderRadius: 12,
                      overflow: "hidden",
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      marginBottom: 6,
                    }}
                  >
                    {quoted.sender_id !== myId &&
                    quoted.senderRole === "desenvolvedor" ? (
                      <GradientName
                        name={quoted.senderName}
                        className="text-[12.5px] font-bold"
                      />
                    ) : (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 12.5,
                          fontWeight: "700",
                          color:
                            quoted.sender_id === myId
                              ? wa.greenText
                              : nameColor(quoted.sender_id, scheme),
                        }}
                      >
                        {quoted.sender_id === myId
                          ? "Você"
                          : quoted.senderName}
                      </Text>
                    )}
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
                        : (quoted.body ??
                          quoted.fileName ??
                          (quoted.hasPhoto ? "Foto" : ""))}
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
                    {hasPhoto && message.localPhotoUri ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Foto da mensagem. Toque para ampliar"
                        onPress={() => onPhotoPress(message.localPhotoUri!)}
                        delayLongPress={250}
                        onLongPress={
                          pending ? undefined : () => setMenuOpen(true)
                        }
                        style={{
                          width: photoWidth,
                          aspectRatio:
                            message.attachment_width &&
                            message.attachment_height
                              ? Math.min(
                                  1.6,
                                  Math.max(
                                    0.6,
                                    message.attachment_width /
                                      message.attachment_height,
                                  ),
                                )
                              : 4 / 3,
                          borderRadius: 16,
                          overflow: "hidden",
                          backgroundColor: wa.quoteOther,
                          marginBottom: message.body ? 2 : 0,
                          opacity: pending ? 0.75 : 1,
                        }}
                      >
                        <ExpoImage
                          source={{ uri: message.localPhotoUri }}
                          accessibilityLabel="Foto enviada no chat"
                          contentFit="cover"
                          cachePolicy="memory-disk"
                          style={{ width: "100%", height: "100%" }}
                        />
                        {pending || failed ? (
                          <View
                            pointerEvents="none"
                            style={{
                              position: "absolute",
                              left: 0,
                              right: 0,
                              top: 0,
                              bottom: 0,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 6,
                                paddingHorizontal: 12,
                                paddingVertical: 7,
                                borderRadius: 999,
                                backgroundColor: "rgba(0,0,0,0.55)",
                              }}
                            >
                              <MaterialSymbol
                                name={failed ? "error" : "schedule"}
                                size={16}
                                color="#FFFFFF"
                              />
                              <Text
                                style={{
                                  fontSize: 13,
                                  fontWeight: "600",
                                  color: "#FFFFFF",
                                  fontVariant: ["tabular-nums"],
                                }}
                              >
                                {failed
                                  ? "Não enviada · segure para tentar de novo"
                                  : message.uploadProgress != null &&
                                      message.uploadProgress > 0
                                    ? `Enviando ${message.uploadProgress}%`
                                    : "Enviando…"}
                              </Text>
                            </View>
                          </View>
                        ) : null}
                      </Pressable>
                    ) : hasPhoto && message.attachment_path ? (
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
                    {hasFile ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Arquivo ${message.file_name}. Toque para abrir`}
                        accessibilityHint="Segure para abrir, baixar, citar ou deletar"
                        onPress={pending || failed ? undefined : () => onOpenFile(message)}
                        delayLongPress={250}
                        onLongPress={
                          pending ? undefined : () => setMenuOpen(true)
                        }
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                          borderRadius: 12,
                          paddingHorizontal: 10,
                          paddingVertical: 10,
                          backgroundColor: mine ? wa.cardMine : wa.cardOther,
                        }}
                      >
                        <View
                          style={{
                            height: 42,
                            width: 42,
                            borderRadius: 21,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: mine
                              ? wa.cardIconMine
                              : wa.cardIconOther,
                          }}
                        >
                          <MaterialSymbol
                            name={fileIcon(message.file_name!)}
                            size={22}
                            color={colors.primary}
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            numberOfLines={2}
                            style={{
                              fontSize: 14.5,
                              fontWeight: "600",
                              color: wa.text,
                            }}
                          >
                            {message.file_name}
                          </Text>
                          <Text
                            style={{
                              fontSize: 12,
                              color: failed ? colors.destructive : wa.muted,
                              fontVariant: ["tabular-nums"],
                            }}
                          >
                            {pending
                              ? message.uploadProgress != null &&
                                message.uploadProgress > 0
                                ? `Enviando ${message.uploadProgress}%`
                                : "Enviando…"
                              : failed
                                ? "Não enviado · segure para tentar de novo"
                                : [
                                    formatFileSize(message.file_size),
                                    chatFileExtension(
                                      message.file_name!,
                                    ).toUpperCase(),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                          </Text>
                        </View>
                        <MaterialSymbol
                          name="download"
                          size={20}
                          color={wa.muted}
                        />
                      </Pressable>
                    ) : null}
                    {bookingCard ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={bookingCardText(bookingCard)}
                        accessibilityHint="Segure para copiar, citar ou deletar"
                        delayLongPress={250}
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
                      inlineMeta ? (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "flex-end",
                            alignSelf: "stretch",
                            gap: 8,
                            marginHorizontal: hasPhoto ? 4 : 0,
                            marginTop: hasPhoto || hasFile ? 6 : 0,
                          }}
                        >
                          <Text
                            style={{
                              flexShrink: 1,
                              fontSize: 15.5,
                              lineHeight: 21,
                              color: wa.text,
                            }}
                          >
                            {message.body}
                          </Text>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 3,
                              // Colado à direita e um pouco pra baixo,
                              // na base da bolha como no WhatsApp —
                              // em mensagem curta não fica logo após
                              // o texto, mais pra esquerda.
                              marginLeft: "auto",
                              transform: [{ translateY: 3 }],
                            }}
                          >
                            {meta}
                          </View>
                        </View>
                      ) : (
                        <Text
                          style={{
                            fontSize: 15.5,
                            lineHeight: 21,
                            color: wa.text,
                            marginHorizontal: hasPhoto ? 4 : 0,
                            marginTop: hasPhoto || hasFile ? 6 : 0,
                          }}
                        >
                          {message.body}
                        </Text>
                      )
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
                ) : inlineMeta ? null : (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "flex-end",
                      alignSelf: "stretch",
                      gap: 3,
                      marginTop: 4,
                      marginBottom: -2,
                      marginHorizontal: bookingCard || hasPhoto ? 4 : 0,
                    }}
                  >
                    {meta}
                  </View>
                )}
                {failed && !photoOnly ? (
                  <Text
                    style={{
                      alignSelf: "stretch",
                      textAlign: "right",
                      marginTop: 4,
                      fontSize: 11.5,
                      fontWeight: "600",
                      color: colors.destructive,
                    }}
                  >
                    Não enviada · toque para tentar de novo
                  </Text>
                ) : null}
              </Pressable>
            </Animated.View>
          </GestureDetector>
        </View>
        <MenuContent align={mine ? "end" : "start"} width={220}>
          {failed ? (
            <>
              <MenuItem
                icon={
                  <MaterialSymbol
                    name="refresh"
                    size={18}
                    color={colors.muted}
                  />
                }
                onSelect={() => onRetry(message)}
              >
                Tentar de novo
              </MenuItem>
              {message.body ? (
                <MenuItem
                  icon={
                    <MaterialSymbol
                      name="content_copy"
                      size={18}
                      color={colors.muted}
                    />
                  }
                  onSelect={() => onCopy(message)}
                >
                  Copiar
                </MenuItem>
              ) : null}
              <MenuItem
                destructive
                icon={
                  <MaterialSymbol
                    name="delete"
                    size={18}
                    color={colors.destructive}
                  />
                }
                onSelect={() => onDiscard(message)}
              >
                Descartar
              </MenuItem>
            </>
          ) : (
            <>
              {hasFile ? (
                <>
                  <MenuItem
                    icon={
                      <MaterialSymbol
                        name="open_in_new"
                        size={18}
                        color={colors.muted}
                      />
                    }
                    onSelect={() => onOpenFile(message)}
                  >
                    Abrir
                  </MenuItem>
                  <MenuItem
                    icon={
                      <MaterialSymbol
                        name="download"
                        size={18}
                        color={colors.muted}
                      />
                    }
                    onSelect={() => onDownloadFile(message)}
                  >
                    Baixar
                  </MenuItem>
                </>
              ) : null}
              {message.body || bookingCard ? (
                <MenuItem
                  icon={
                    <MaterialSymbol
                      name="content_copy"
                      size={18}
                      color={colors.muted}
                    />
                  }
                  onSelect={() => onCopy(message)}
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
                onSelect={() => onReply(message)}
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
                  onSelect={() => onDelete(message)}
                >
                  Deletar
                </MenuItem>
              ) : null}
            </>
          )}
        </MenuContent>
      </Menu>
    </View>
  );
});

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
  const { colors, scheme } = useAppTheme();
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
const ChatPhoto = memo(function ChatPhoto({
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
  const { colors, scheme } = useAppTheme();
  const wa = WA[scheme];
  // URL já assinada entra no primeiro render (1.16.0): remontar a
  // bolha na lista virtualizada não pisca o ícone nem reassina.
  const [url, setUrl] = useState<string | null>(() =>
    peekSignedChatPhotoUrl(path),
  );
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (url) return;
    let active = true;
    void signedChatPhotoUrl(path).then((signed) => {
      if (!active) return;
      if (signed) setUrl(signed);
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [path, url]);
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
      delayLongPress={250}
      onLongPress={onLongPress}
      style={{
        width,
        aspectRatio: ratio,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: wa.quoteOther,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: withCaption ? 2 : 0,
      }}
    >
      {url ? (
        <ExpoImage
          // cacheKey pelo caminho (1.16.0): a foto baixada é
          // reaproveitada do disco mesmo quando a URL assinada
          // muda ao expirar — sem baixar de novo a cada montagem.
          source={{ uri: url, cacheKey: path }}
          accessibilityLabel="Foto enviada no chat"
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={path}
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
});

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
