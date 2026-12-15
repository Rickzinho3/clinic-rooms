/**
 * Tipos do domínio, espelhando o schema em supabase/migrations/.
 * Regra de privacidade: nenhum tipo aqui carrega dado de paciente —
 * uma reserva só conhece profissional, sala, modalidade e período.
 */

export type UserRole = "desenvolvedor" | "admin" | "profissional";
export type ProfileStatus = "ativo" | "inativo";

/** Desenvolvedor e administração têm as mesmas permissões no app e no banco. */
export function isAdminRole(role: UserRole | null | undefined): boolean {
  return role === "admin" || role === "desenvolvedor";
}

export function roleLabel(role: UserRole): string {
  return role === "desenvolvedor"
    ? "Desenvolvedor"
    : role === "admin"
      ? "Administração"
      : "Profissional";
}

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  /** Caminho da foto no bucket privado `avatars` (null = sem foto). */
  avatar_path: string | null;
  role: UserRole;
  status: ProfileStatus;
  created_at: string;
  updated_at: string;
}

/** Modalidade de atendimento (convencional, lúdico infantil, casal, grupo). */
export interface RoomType {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Room {
  id: string;
  name: string;
  description: string | null;
  capacity: number | null;
  color: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Quais modalidades cada sala atende (configurado pela administração). */
export interface RoomTypeCompatibility {
  room_id: string;
  room_type_id: string;
  created_at: string;
}

export type SeriesFrequency = "semanal" | "quinzenal";
export type SeriesStatus = "ativa" | "cancelada";

export interface BookingSeries {
  id: string;
  professional_id: string;
  room_id: string;
  room_type_id: string;
  frequency: SeriesFrequency;
  starts_on: string; // data (YYYY-MM-DD) no fuso da clínica
  ends_on: string;
  start_time: string; // hora local (HH:MM:SS)
  end_time: string;
  status: SeriesStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type BookingStatus = "confirmada" | "cancelada";

export interface Booking {
  id: string;
  room_id: string;
  room_type_id: string;
  professional_id: string;
  series_id: string | null;
  starts_at: string; // timestamptz ISO
  ends_at: string;
  status: BookingStatus;
  created_by: string;
  cancelled_by: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export type ExchangeStatus = "pendente" | "aceita" | "recusada" | "cancelada";

export interface RoomExchange {
  id: string;
  requester_booking_id: string;
  target_booking_id: string;
  requester_id: string;
  target_id: string;
  status: ExchangeStatus;
  message: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  reference: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface RoomBlock {
  id: string;
  room_id: string;
  starts_at: string;
  ends_at: string;
  reason: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  user_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type ChatConversationKind = "equipe" | "direta";

export interface ChatConversation {
  id: string;
  kind: ChatConversationKind;
  direct_key: string | null;
  created_by: string | null;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * 'troca' é o futuro pedido de troca pelo chat (ainda não
 * implementado); 'reserva' é o card da minha próxima reserva (0.15.0),
 * criado só pela RPC send_chat_booking_card com payload do banco.
 */
export type ChatMessageKind = "texto" | "troca" | "reserva";

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: ChatMessageKind;
  /** null depois de apagada (soft delete limpa o corpo no banco). */
  body: string | null;
  exchange_id: string | null;
  payload: Record<string, unknown>;
  /** Mensagem citada nesta (0.13.0), sempre da mesma conversa. */
  reply_to_id: string | null;
  /** Preenchido quando a autora apaga a mensagem (0.13.0). */
  deleted_at: string | null;
  /** Foto anexada (0.14.0): caminho no bucket privado chat-fotos. */
  attachment_path: string | null;
  attachment_width: number | null;
  attachment_height: number | null;
  /** Arquivo anexado (0.29.0): metadados; caminho em attachment_path. */
  file_name: string | null;
  file_mime_type: string | null;
  file_size: number | null;
  created_at: string;
}
