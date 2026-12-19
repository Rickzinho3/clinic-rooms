import AsyncStorage from "@react-native-async-storage/async-storage";

import type {
  ChatConversationSummary,
  ChatMessageDetailed,
  ChatPerson,
} from "./chat";

/**
 * Cache local do chat (0.27.0): cópia neste aparelho da lista de
 * conversas e das mensagens recentes de cada conversa, para abrir na
 * hora sem a tela "Carregando conversa…" — o servidor é buscado em
 * segundo plano e fundido (stale-while-revalidate).
 *
 * Desenho:
 * - AsyncStorage (o mesmo storage da sessão do Supabase), chaves
 *   `entre-salas:chat-cache:v1:<userId>:...` — cada conta tem o seu
 *   cache, e sair da conta apaga o dela (ver auth.tsx).
 * - Teto: últimas 200 mensagens por conversa e no máximo 30
 *   conversas guardadas (as abertas mais recentemente).
 * - Só mensagem confirmada pelo servidor entra: bolha otimista
 *   pendente/falha nunca é gravada como se fosse real, e a URI local
 *   de foto não vai para o cache — foto guarda só o `attachment_path`
 *   e a URL assinada é refeita ao exibir (URL velha expira).
 * - Limpar (Configurações → Armazenamento) apaga só esta cópia
 *   local: nada some do servidor nem da conversa das outras pessoas,
 *   e o cache se reconstrói na próxima abertura do chat.
 * - Nenhum dado de paciente: o chat só tem profissional, sala,
 *   modalidade e horário, como o resto do app.
 */

const PREFIX = "entre-salas:chat-cache:v1:";
export const CHAT_CACHE_MAX_MESSAGES = 200;
export const CHAT_CACHE_MAX_CONVERSATIONS = 30;

export interface ChatListCache {
  people: ChatPerson[];
  summaries: ChatConversationSummary[];
  savedAt: string;
}

export interface ChatConversationCache {
  conversationId: string;
  messages: ChatMessageDetailed[];
  participantsReadAt: Record<string, string | null>;
  hasOlder: boolean;
  savedAt: string;
}

export interface ChatCacheStats {
  conversations: number;
  messages: number;
  /** Tamanho aproximado do JSON guardado, em bytes. */
  bytes: number;
}

/**
 * Assinatura do último conteúdo gravado por chave (1.16.0): mudança
 * que não altera o conteúdo guardado (tick de leitura já gravado,
 * eco do realtime, reabrir a mesma conversa) não regrava as até 200
 * mensagens no AsyncStorage de novo.
 */
const lastSavedSignature = new Map<string, string>();
const knownConversationKeys = new Set<string>();

function userPrefix(userId: string): string {
  return `${PREFIX}${userId}:`;
}

function listKey(userId: string): string {
  return `${userPrefix(userId)}list`;
}

function conversationKey(userId: string, conversationId: string): string {
  return `${userPrefix(userId)}conv:${conversationId}`;
}

/** Tira os campos só do cliente antes de gravar (otimista não é real). */
function sanitizeMessage(
  message: ChatMessageDetailed,
): ChatMessageDetailed | null {
  if (message.deliveryState || message.id.startsWith("local-")) return null;
  const clean = { ...message };
  delete clean.clientId;
  delete clean.deliveryState;
  delete clean.localPhotoUri;
  return clean;
}

function sanitizeMessages(
  messages: ChatMessageDetailed[],
): ChatMessageDetailed[] {
  return messages
    .map(sanitizeMessage)
    .filter((m): m is ChatMessageDetailed => m !== null)
    .sort(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    )
    .slice(-CHAT_CACHE_MAX_MESSAGES);
}

function parse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function loadChatListCache(
  userId: string,
): Promise<ChatListCache | null> {
  try {
    const cached = parse<ChatListCache>(
      await AsyncStorage.getItem(listKey(userId)),
    );
    if (!cached || !Array.isArray(cached.summaries)) return null;
    return {
      // Cache de versão anterior pode não ter status/clearedAt/senderRole.
      people: (Array.isArray(cached.people) ? cached.people : []).map(
        (person) => ({ ...person, status: person.status ?? "ativo" }),
      ),
      summaries: cached.summaries.map((summary) => ({
        ...summary,
        clearedAt: summary.clearedAt ?? null,
        lastMessage: summary.lastMessage
          ? {
              ...summary.lastMessage,
              senderRole: summary.lastMessage.senderRole ?? "profissional",
            }
          : null,
      })),
      savedAt: cached.savedAt,
    };
  } catch {
    return null;
  }
}

export async function saveChatListCache(
  userId: string,
  people: ChatPerson[],
  summaries: ChatConversationSummary[],
): Promise<void> {
  try {
    const key = listKey(userId);
    const signature = JSON.stringify([people, summaries]);
    if (lastSavedSignature.get(key) === signature) return;
    const payload: ChatListCache = {
      people,
      summaries,
      savedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(key, JSON.stringify(payload));
    lastSavedSignature.set(key, signature);
  } catch {
    // Cache é otimização: falhar ao gravar nunca quebra o chat.
  }
}

export async function loadChatConversationCache(
  userId: string,
  conversationId: string,
): Promise<ChatConversationCache | null> {
  try {
    const cached = parse<ChatConversationCache>(
      await AsyncStorage.getItem(conversationKey(userId, conversationId)),
    );
    if (!cached || !Array.isArray(cached.messages)) return null;
    return {
      conversationId,
      messages: sanitizeMessages(cached.messages).map((message) => ({
        ...message,
        senderRole: message.senderRole ?? "profissional",
        quoted: message.quoted
          ? {
              ...message.quoted,
              senderRole: message.quoted.senderRole ?? "profissional",
            }
          : null,
      })),
      participantsReadAt: cached.participantsReadAt ?? {},
      hasOlder: Boolean(cached.hasOlder),
      savedAt: cached.savedAt,
    };
  } catch {
    return null;
  }
}

export async function saveChatConversationCache(
  userId: string,
  conversationId: string,
  messages: ChatMessageDetailed[],
  participantsReadAt: Record<string, string | null>,
  hasOlder: boolean,
): Promise<void> {
  try {
    const clean = sanitizeMessages(messages);
    const key = conversationKey(userId, conversationId);
    // Assinatura barata do conteúdo: id + estado que muda na tela.
    // Igual à última gravada = nada novo para guardar.
    const signature = [
      hasOlder ? "1" : "0",
      ...Object.entries(participantsReadAt)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, readAt]) => `${id}=${readAt ?? ""}`),
      ...clean.map(
        (m) =>
          `${m.id}:${m.deleted_at ?? ""}:${m.body?.length ?? 0}:${
            m.attachment_path ?? ""
          }:${m.file_name ?? ""}`,
      ),
    ].join("|");
    if (lastSavedSignature.get(key) === signature) return;
    const payload: ChatConversationCache = {
      conversationId,
      messages: clean,
      participantsReadAt,
      hasOlder,
      savedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(key, JSON.stringify(payload));
    lastSavedSignature.set(key, signature);
    // Poda (listar chaves + ler todas) só quando uma conversa nova
    // entra no cache nesta sessão, não a cada gravação.
    if (!knownConversationKeys.has(key)) {
      knownConversationKeys.add(key);
      await pruneConversations(userId);
    }
  } catch {
    // Idem: gravar cache nunca pode derrubar a conversa aberta.
  }
}

/** Mantém só as conversas abertas mais recentemente (teto do cache). */
async function pruneConversations(userId: string): Promise<void> {
  const prefix = `${userPrefix(userId)}conv:`;
  const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
    key.startsWith(prefix),
  );
  if (keys.length <= CHAT_CACHE_MAX_CONVERSATIONS) return;
  const pairs = await AsyncStorage.multiGet(keys);
  const bySavedAt = pairs
    .map(([key, raw]) => ({
      key,
      savedAt: parse<ChatConversationCache>(raw)?.savedAt ?? "",
    }))
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const excess = bySavedAt
    .slice(CHAT_CACHE_MAX_CONVERSATIONS)
    .map((entry) => entry.key);
  if (excess.length > 0) await AsyncStorage.multiRemove(excess);
}

/** Quanto há guardado para esta conta (página Armazenamento). */
export async function getChatCacheStats(
  userId: string,
): Promise<ChatCacheStats> {
  try {
    const prefix = userPrefix(userId);
    const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
      key.startsWith(prefix),
    );
    if (keys.length === 0) return { conversations: 0, messages: 0, bytes: 0 };
    const pairs = await AsyncStorage.multiGet(keys);
    let bytes = 0;
    let messages = 0;
    let conversations = 0;
    for (const [key, raw] of pairs) {
      if (!raw) continue;
      // Aproximado: comprimento do JSON (UTF-16) — suficiente para
      // mostrar KB/MB na página, sem fingir precisão de disco.
      bytes += raw.length;
      if (key.includes(":conv:")) {
        conversations += 1;
        const cached = parse<ChatConversationCache>(raw);
        messages += cached?.messages.length ?? 0;
      } else if (conversations === 0) {
        // Só a lista guardada ainda: conta as conversas dela.
        const cached = parse<ChatListCache>(raw);
        conversations = cached?.summaries.length ?? 0;
      }
    }
    return { conversations, messages, bytes };
  } catch {
    return { conversations: 0, messages: 0, bytes: 0 };
  }
}

/**
 * Apaga o cache do chat. Com userId, só o daquela conta (logout,
 * botão em Configurações); sem, o de todas (troca de conta sem sessão
 * anterior conhecida). Não toca na sessão do Supabase nem em nada do
 * servidor.
 */
export async function clearChatCache(userId?: string): Promise<void> {
  try {
    const prefix = userId ? userPrefix(userId) : PREFIX;
    const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
      key.startsWith(prefix),
    );
    for (const key of keys) {
      lastSavedSignature.delete(key);
      knownConversationKeys.delete(key);
    }
    if (keys.length > 0) await AsyncStorage.multiRemove(keys);
  } catch {
    // Limpar é best-effort: se o storage falhar, a próxima abertura
    // simplesmente busca do servidor como sempre.
  }
}

/** Apaga só o cache de uma conversa (limpar conversa, 0.30.0). */
export async function clearChatConversationCache(
  userId: string,
  conversationId: string,
): Promise<void> {
  try {
    const key = conversationKey(userId, conversationId);
    lastSavedSignature.delete(key);
    knownConversationKeys.delete(key);
    await AsyncStorage.removeItem(key);
  } catch {
    // Best-effort, como o resto do cache.
  }
}
