import { traduzErroDados } from "./agenda-data";
import { fetchAvatarPaths } from "./avatar";
import { supabase } from "./supabase";
import type { ChatMessage, Profile } from "./types";

/**
 * Chat da equipe (0.11.0): conversa da equipe + conversas diretas,
 * com Realtime. Citações e apagar a própria mensagem desde a 0.13.0
 * (migration 20261214111500). Estrutura pronta para o futuro pedido
 * de troca pelo chat (kind 'troca' + exchange_id) — ainda não
 * implementado. Nenhum dado de paciente, como todo o app.
 */

export interface ChatPerson {
  id: string;
  display_name: string;
  role: Profile["role"];
  avatar_path: string | null;
}

/** Resumo da mensagem citada, para exibir acima do corpo. */
export interface ChatQuotedMessage {
  id: string;
  sender_id: string;
  senderName: string;
  /** null quando a citada foi apagada. */
  body: string | null;
  deleted_at: string | null;
}

export interface ChatMessageDetailed extends ChatMessage {
  senderName: string;
  senderAvatarPath: string | null;
  quoted: ChatQuotedMessage | null;
}

function requireSupabase() {
  if (!supabase) throw new Error("Supabase não configurado.");
  return supabase;
}

/** true quando o erro é "tabela/função do chat ainda não existe". */
export function isChatMigrationMissing(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : "";
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  // PGRST202/PGRST205: função/tabela fora do schema cache do PostgREST.
  // PGRST204: coluna fora do schema cache. 42P01/42883/42703: tabela,
  // função ou coluna inexistente no Postgres.
  if (
    [
      "PGRST200",
      "PGRST202",
      "PGRST204",
      "PGRST205",
      "42P01",
      "42703",
      "42883",
    ].includes(
      code,
    )
  )
    return true;
  const m = message.toLowerCase();
  return (
    m.includes("ensure_team_chat") ||
    m.includes("ensure_direct_chat") ||
    m.includes("delete_chat_message") ||
    m.includes("reply_to_id") ||
    m.includes("deleted_at") ||
    (m.includes("chat_") &&
      (m.includes("does not exist") ||
        m.includes("schema cache") ||
        m.includes("could not find")))
  );
}

export function traduzErroChat(error: unknown): string {
  // O detalhe real do erro sempre aparece: sem ele, uma falha de
  // permissão/cache vira um genérico impossível de diagnosticar
  // (foi o que escondeu o envio com citação quebrado na 0.13.0).
  const detail =
    typeof error === "object" && error !== null
      ? [
          "code" in error ? String((error as { code: unknown }).code) : "",
          "message" in error
            ? String((error as { message: unknown }).message)
            : "",
        ]
          .filter(Boolean)
          .join(": ")
      : error instanceof Error
        ? error.message
        : "";
  const suffix = detail ? ` (${detail.slice(0, 180)})` : "";
  if (isChatMigrationMissing(error)) {
    return `O chat ainda não foi ativado no banco (ou o cache do Supabase não recarregou). Rode a última migration do chat no SQL Editor — supabase/migrations/20261214120000_chat_citacao_envio.sql — e tente de novo.${suffix}`;
  }
  return `${traduzErroDados(error)}${suffix}`;
}

export async function fetchChatPeople(): Promise<ChatPerson[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("profiles")
    .select("id, display_name, role")
    .eq("status", "ativo")
    .order("display_name");
  if (error) throw error;
  const avatarPaths = await fetchAvatarPaths();
  return ((data as ChatPerson[] | null) ?? []).map((person) => ({
    ...person,
    avatar_path: avatarPaths.get(person.id) ?? null,
  }));
}

export async function ensureTeamChat(): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("ensure_team_chat");
  if (error) throw error;
  return data as string;
}

export async function ensureDirectChat(otherId: string): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("ensure_direct_chat", {
    p_other_id: otherId,
  });
  if (error) throw error;
  return data as string;
}

type QuotedRow = {
  id: string;
  sender_id: string;
  body: string | null;
  deleted_at: string | null;
  sender: { display_name: string } | null;
};

type MessageRow = ChatMessage & {
  sender: { display_name: string } | null;
  quoted?: QuotedRow | null;
};

const MESSAGE_SELECT =
  "*, sender:profiles!chat_messages_sender_id_fkey(display_name), " +
  "quoted:chat_messages!chat_messages_reply_to_id_fkey(" +
  "id, sender_id, body, deleted_at, " +
  "sender:profiles!chat_messages_sender_id_fkey(display_name))";
const MESSAGE_SELECT_SEM_CITACAO =
  "*, sender:profiles!chat_messages_sender_id_fkey(display_name)";

function detailed(
  row: MessageRow,
  avatarPaths: Map<string, string | null>,
): ChatMessageDetailed {
  const { sender, quoted, ...message } = row;
  return {
    ...message,
    // Banco sem a migration 0.13.0 não tem as colunas; normaliza.
    reply_to_id: message.reply_to_id ?? null,
    deleted_at: message.deleted_at ?? null,
    senderName: sender?.display_name ?? "Profissional",
    senderAvatarPath: avatarPaths.get(message.sender_id) ?? null,
    quoted: quoted
      ? {
          id: quoted.id,
          sender_id: quoted.sender_id,
          senderName: quoted.sender?.display_name ?? "Profissional",
          body: quoted.deleted_at ? null : quoted.body,
          deleted_at: quoted.deleted_at ?? null,
        }
      : null,
  };
}

/** Monta o resumo da citação a partir de uma mensagem já carregada. */
export function quotedFromMessage(
  message: ChatMessageDetailed,
): ChatQuotedMessage {
  return {
    id: message.id,
    sender_id: message.sender_id,
    senderName: message.senderName,
    body: message.deleted_at ? null : message.body,
    deleted_at: message.deleted_at,
  };
}

export async function fetchChatMessages(
  conversationId: string,
  limit = 200,
  before?: { created_at: string; id: string },
): Promise<ChatMessageDetailed[]> {
  const client = requireSupabase();
  const run = async (select: string) => {
    let query = client
      .from("chat_messages")
      .select(select)
      .eq("conversation_id", conversationId);
    if (before) {
      // Cursor estável (created_at, id): mensagens do mesmo instante não
      // somem nem duplicam entre páginas.
      query = query.or(
        `created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`,
      );
    }
    return query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
  };
  let { data, error } = await run(MESSAGE_SELECT);
  if (error && isChatMigrationMissing(error)) {
    // Migration das citações ainda não rodou: o chat abre sem citação
    // embutida em vez de quebrar; citar/apagar avisam o caminho.
    ({ data, error } = await run(MESSAGE_SELECT_SEM_CITACAO));
  }
  if (error) throw error;
  const avatarPaths = await fetchAvatarPaths();
  const messages = ((data as MessageRow[] | null) ?? [])
    .map((row) => detailed(row, avatarPaths))
    .reverse();
  // Se o embed da citada não veio (fallback sem citação), resolve o
  // resumo a partir das mensagens já carregadas nesta página.
  const byId = new Map(messages.map((m) => [m.id, m]));
  return messages.map((message) => {
    if (message.quoted || !message.reply_to_id) return message;
    const original = byId.get(message.reply_to_id);
    return original
      ? { ...message, quoted: quotedFromMessage(original) }
      : message;
  });
}

/** Uma mensagem pelo id (para resolver a citação que chegou ao vivo). */
export async function fetchChatMessage(
  messageId: string,
): Promise<ChatMessageDetailed | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("chat_messages")
    .select(MESSAGE_SELECT)
    .eq("id", messageId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const avatarPaths = await fetchAvatarPaths();
  return detailed(data as unknown as MessageRow, avatarPaths);
}

export async function sendChatMessage(
  conversationId: string,
  senderId: string,
  body: string,
  replyToId?: string | null,
): Promise<ChatMessageDetailed> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      kind: "texto",
      body: body.trim(),
      // Só manda a coluna citando: sem citação, o envio continua
      // funcionando mesmo antes da migration 0.13.0.
      ...(replyToId ? { reply_to_id: replyToId } : {}),
    })
    // O retorno do insert NUNCA pede o embed autorreferente da citada:
    // se o PostgREST não resolver essa relação no returning, o insert
    // inteiro falha e a mensagem com citação não envia (0.13.0). Quem
    // chama já tem a citada carregada e completa a bolha localmente;
    // a busca do histórico continua trazendo o resumo embutido.
    .select(MESSAGE_SELECT_SEM_CITACAO)
    .single();
  if (error) throw error;
  const avatarPaths = await fetchAvatarPaths();
  return detailed(data as unknown as MessageRow, avatarPaths);
}

/**
 * Apaga a própria mensagem (soft delete via RPC): o corpo some do
 * banco e todas veem "Mensagem apagada", inclusive ao vivo.
 * Retorna o deleted_at do servidor.
 */
export async function deleteChatMessage(
  messageId: string,
): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("delete_chat_message", {
    p_message_id: messageId,
  });
  if (error) throw error;
  return data as string;
}

export async function markChatRead(
  conversationId: string,
  userId: string,
  // Horário da última mensagem vista (do servidor), nunca o relógio do
  // aparelho: relógio adiantado marcaria mensagens futuras como lidas.
  lastSeenAt?: string,
): Promise<void> {
  const client = requireSupabase();
  await client
    .from("chat_participants")
    .update({ last_read_at: lastSeenAt ?? new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
}

/**
 * Assina mensagens novas e alteradas da conversa (apagar chega como
 * UPDATE com body null); retorna a função de cancelar.
 */
let subscriptionSeq = 0;

export function subscribeChatMessages(
  conversationId: string,
  onMessage: (message: ChatMessage) => void,
  onSubscribed?: () => void,
  onMessageUpdated?: (message: ChatMessage) => void,
): () => void {
  const client = requireSupabase();
  // Nome único por assinatura: reusar o tópico de um canal ainda sendo
  // removido faz o supabase-js devolver o canal antigo já assinado, e o
  // .on() seguinte quebra ("cannot add callbacks after subscribe").
  subscriptionSeq += 1;
  const channel = client
    .channel(`chat-${conversationId}-${subscriptionSeq}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "chat_messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => onMessage(payload.new as ChatMessage),
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "chat_messages",
        // Sem filtro no servidor: em UPDATE ele pode não casar sem
        // replica identity full (que vazaria o corpo antigo no
        // payload.old). A RLS continua barrando quem não participa
        // da conversa; aqui só passa a conversa aberta.
      },
      (payload) => {
        const updated = payload.new as ChatMessage;
        if (updated.conversation_id === conversationId) {
          onMessageUpdated?.(updated);
        }
      },
    )
    .subscribe((status) => {
      // (Re)assinou: quem chama recarrega e funde, cobrindo mensagens
      // que chegaram enquanto o socket estava fora.
      if (status === "SUBSCRIBED") onSubscribed?.();
    });
  return () => {
    void client.removeChannel(channel);
  };
}
