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
  email: string;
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
  const m = message.toLowerCase();
  return (
    m.includes("chat_") ||
    m.includes("ensure_team_chat") ||
    m.includes("ensure_direct_chat") ||
    m.includes("schema cache")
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
    .select("id, display_name, email, role")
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
): Promise<ChatMessageDetailed[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("chat_messages")
    .select("*, sender:profiles!chat_messages_sender_id_fkey(display_name)")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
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
): Promise<void> {
  const client = requireSupabase();
  await client
    .from("chat_participants")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);
}

/** Assina mensagens novas da conversa; retorna a função de cancelar. */
export function subscribeChatMessages(
  conversationId: string,
  onMessage: (message: ChatMessage) => void,
): () => void {
  const client = requireSupabase();
  const channel = client
    .channel(`chat-${conversationId}`)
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
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}
