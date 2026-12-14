import { traduzErroDados } from "./agenda-data";
import { fetchAvatarPaths } from "./avatar";
import { supabase } from "./supabase";
import type { ChatMessage, Profile } from "./types";

/**
 * Chat da equipe (0.11.0): conversa da equipe + conversas diretas,
 * com Realtime. Estrutura pronta para o futuro pedido de troca pelo
 * chat (kind 'troca' + exchange_id) — ainda não implementado.
 * Nenhum dado de paciente, como todo o app.
 */

export interface ChatPerson {
  id: string;
  display_name: string;
  role: Profile["role"];
  avatar_path: string | null;
}

export interface ChatMessageDetailed extends ChatMessage {
  senderName: string;
  senderAvatarPath: string | null;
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
  // 42P01/42883: tabela/função inexistente no Postgres.
  if (["PGRST202", "PGRST205", "42P01", "42883"].includes(code)) return true;
  const m = message.toLowerCase();
  return (
    m.includes("ensure_team_chat") ||
    m.includes("ensure_direct_chat") ||
    (m.includes("chat_") &&
      (m.includes("does not exist") ||
        m.includes("schema cache") ||
        m.includes("could not find")))
  );
}

export function traduzErroChat(error: unknown): string {
  if (isChatMigrationMissing(error)) {
    return "O chat ainda não foi ativado no banco. Rode a migration supabase/migrations/20261214101500_chat.sql no SQL Editor do Supabase e tente de novo.";
  }
  return traduzErroDados(error);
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

type MessageRow = ChatMessage & {
  sender: { display_name: string } | null;
};

function detailed(
  row: MessageRow,
  avatarPaths: Map<string, string | null>,
): ChatMessageDetailed {
  const { sender, ...message } = row;
  return {
    ...message,
    senderName: sender?.display_name ?? "Profissional",
    senderAvatarPath: avatarPaths.get(message.sender_id) ?? null,
  };
}

export async function fetchChatMessages(
  conversationId: string,
  limit = 200,
  before?: { created_at: string; id: string },
): Promise<ChatMessageDetailed[]> {
  const client = requireSupabase();
  let query = client
    .from("chat_messages")
    .select("*, sender:profiles!chat_messages_sender_id_fkey(display_name)")
    .eq("conversation_id", conversationId);
  if (before) {
    // Cursor estável (created_at, id): mensagens do mesmo instante não
    // somem nem duplicam entre páginas.
    query = query.or(
      `created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`,
    );
  }
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw error;
  const avatarPaths = await fetchAvatarPaths();
  return ((data as MessageRow[] | null) ?? [])
    .map((row) => detailed(row, avatarPaths))
    .reverse();
}

export async function sendChatMessage(
  conversationId: string,
  senderId: string,
  body: string,
): Promise<ChatMessageDetailed> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      kind: "texto",
      body: body.trim(),
    })
    .select("*, sender:profiles!chat_messages_sender_id_fkey(display_name)")
    .single();
  if (error) throw error;
  const avatarPaths = await fetchAvatarPaths();
  return detailed(data as MessageRow, avatarPaths);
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

/** Assina mensagens novas da conversa; retorna a função de cancelar. */
let subscriptionSeq = 0;

export function subscribeChatMessages(
  conversationId: string,
  onMessage: (message: ChatMessage) => void,
  onSubscribed?: () => void,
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
    .subscribe((status) => {
      // (Re)assinou: quem chama recarrega e funde, cobrindo mensagens
      // que chegaram enquanto o socket estava fora.
      if (status === "SUBSCRIBED") onSubscribed?.();
    });
  return () => {
    void client.removeChannel(channel);
  };
}
