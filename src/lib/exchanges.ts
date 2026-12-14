import type { BookingDetailed } from "./agenda-data";
import { supabase } from "./supabase";
import type {
  AppNotification,
  Booking,
  RoomExchange,
  RoomTypeCompatibility,
} from "./types";

/**
 * Trocas de sala e avisos (fase 5).
 *
 * Quem manda é o banco: o pedido nasce por insert direto em
 * `room_exchanges` (a RLS exige reserva própria confirmada pedindo para
 * reserva confirmada de outra pessoa — inclusive para a administração,
 * que só pede das próprias reservas) e aceitar/recusar/cancelar só pelas
 * RPCs `accept_room_exchange` / `reject_room_exchange` /
 * `cancel_room_exchange`. As notificações são inseridas pelos
 * triggers/RPCs; aqui só lemos e marcamos como lidas.
 * Nenhum dado de paciente existe nestas chamadas, por desenho.
 */

export interface ExchangeDetailed extends RoomExchange {
  /** Reserva de quem pediu (null se ela não existir mais). */
  requesterBooking: BookingDetailed | null;
  /** Reserva de quem recebeu o pedido (null se ela não existir mais). */
  targetBooking: BookingDetailed | null;
  requesterName: string;
  targetName: string;
}

export interface ExchangesData {
  exchanges: ExchangeDetailed[];
  compatibility: RoomTypeCompatibility[];
  /** Conjunto "roomId|roomTypeId" para checar compatibilidade cruzada. */
  compatSet: Set<string>;
}

export interface ExchangeCandidatesData {
  /** Minha reserva (null se não encontrada). */
  myBooking: BookingDetailed | null;
  /** Reservas futuras confirmadas de outras pessoas, por horário. */
  candidates: BookingDetailed[];
  compatibility: RoomTypeCompatibility[];
  compatSet: Set<string>;
  /**
   * Pedidos pendentes envolvendo a minha reserva (nos dois sentidos).
   * O índice único do banco só barra o par direcionado; a interface usa
   * isto para barrar duplicado também no sentido invertido.
   */
  pendingPairs: RoomExchange[];
}

/** Erro de troca já traduzido, pronto para mostrar na tela. */
export class ExchangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExchangeError";
  }
}

interface SupabaseErrorLike {
  message?: unknown;
  code?: unknown;
  details?: unknown;
}

/**
 * Traduz erros do Supabase/PostgreSQL para pt-BR acionável.
 * As mensagens das RPCs/triggers já nascem em pt-BR no banco; aqui elas
 * são reconhecidas e devolvidas numa forma curta. Erro desconhecido vira
 * uma frase genérica — nunca a mensagem crua.
 */
export function traduzErroTroca(error: unknown): string {
  if (error instanceof ExchangeError) return error.message;
  const like =
    typeof error === "object" && error !== null
      ? (error as SupabaseErrorLike)
      : {};
  const message = typeof like.message === "string" ? like.message : "";
  const code = typeof like.code === "string" ? like.code : "";
  const m = message.toLowerCase();

  if (
    m.includes("network") ||
    m.includes("fetch") ||
    m.includes("timeout") ||
    m.includes("timed out")
  ) {
    return "Sem conexão com o servidor. Verifique a internet e tente de novo — nada foi alterado.";
  }
  if (m.includes("já foi decidido")) {
    return "Este pedido já foi decidido (aceito, recusado ou cancelado). Atualize a lista para ver o estado atual.";
  }
  if (m.includes("só quem recebeu o pedido")) {
    return "Só quem recebeu o pedido (ou a administração) pode aceitar ou recusar esta troca.";
  }
  if (m.includes("só quem pediu a troca")) {
    return "Só quem pediu a troca (ou a administração) pode cancelar este pedido.";
  }
  if (m.includes("mudaram de dono")) {
    return "As reservas mudaram de dona desde o pedido. Este pedido não vale mais — peça uma nova troca a partir da reserva atual.";
  }
  if (m.includes("precisam estar confirmadas")) {
    return "Uma das reservas não está mais confirmada (pode ter sido cancelada), então a troca não pode ser aceita. Recuse ou cancele o pedido para limpar a lista.";
  }
  if (m.includes("só é possível trocar reservas futuras")) {
    return "Uma das reservas já começou ou passou, então a troca não pode mais ser aceita. Recuse ou cancele o pedido para limpar a lista.";
  }
  if (
    m.includes("não é compatível com a modalidade da outra") ||
    m.includes("não é compatível com a modalidade escolhida")
  ) {
    return "Uma das salas não atende a modalidade da outra reserva, então esta troca não pode ser aceita. Escolha outra reserva ou fale com a administração.";
  }
  if (
    m.includes("geraria conflito") ||
    m.includes("bookings_room_no_overlap") ||
    m.includes("conflicting key") ||
    m.includes("exclusion")
  ) {
    return "A troca geraria conflito de horário em uma das salas (outra reserva ou bloqueio no caminho). Nada foi alterado e o pedido continua pendente.";
  }
  if (m.includes("bloqueada neste horário")) {
    return "Uma das salas está bloqueada no horário da outra reserva, então a troca não pode ser aceita agora. Nada foi alterado e o pedido continua pendente.";
  }
  if (code === "23P01") {
    return "A troca geraria conflito de horário em uma das salas. Nada foi alterado e o pedido continua pendente.";
  }
  if (
    code === "23505" ||
    m.includes("room_exchanges_pending_pair") ||
    m.includes("duplicate key")
  ) {
    return "Já existe um pedido de troca pendente entre essas duas reservas. Aguarde a resposta ou cancele o pedido atual na aba Trocas.";
  }
  if (m.includes("pedido de troca não encontrado")) {
    return "Este pedido de troca não foi encontrado — ele pode já ter sido resolvido. Atualize a lista.";
  }
  if (
    m.includes("uma das reservas da troca não existe") ||
    code === "P0002"
  ) {
    return "Uma das reservas desta troca não existe mais. Atualize a lista e confira a agenda.";
  }
  if (m.includes("sala está inativa") || m.includes("sala não encontrada")) {
    return "Uma das salas não está mais disponível para reservas, então a troca não pode ser aceita. Fale com a administração.";
  }
  if (
    m.includes("modalidade está inativa") ||
    m.includes("modalidade não encontrada")
  ) {
    return "Uma das modalidades não está mais disponível, então a troca não pode ser aceita. Fale com a administração.";
  }
  if (
    m.includes("profissional inativo") ||
    m.includes("profissional não encontrado")
  ) {
    return "Uma das profissionais não está ativa, então a troca não pode ser aceita. Fale com a administração.";
  }
  if (m.includes("estar logado") || m.includes("perfil ativo")) {
    return "Sua conta precisa estar ativa para mexer em trocas. Se precisar, fale com a administração.";
  }
  if (
    code === "42501" ||
    m.includes("row-level security") ||
    m.includes("permission denied")
  ) {
    return "O servidor não aceitou este pedido. Confira se as duas reservas estão confirmadas e futuras e se o pedido parte de uma reserva sua — pedido de troca só a dona da reserva faz.";
  }
  if (m.includes("jwt") || m.includes("unauthorized") || m.includes("token")) {
    return "Sua sessão expirou. Saia e entre de novo.";
  }
  if (m.includes("does not exist") || m.includes("schema cache")) {
    return "A estrutura do banco ainda não está pronta. Fale com a administração.";
  }
  if (code === "23514" || code === "23503") {
    return "O servidor recusou esta troca. Confira se as duas reservas continuam confirmadas e futuras e tente de novo.";
  }
  return "Não foi possível concluir agora. Tente de novo em instantes.";
}

function requireSupabase() {
  if (!supabase) throw new ExchangeError("Supabase não configurado.");
  return supabase;
}

const BOOKING_DETAILED_SELECT =
  "*, room:rooms(id, name, color), roomType:room_types(id, name), professional:profiles!bookings_professional_id_fkey(id, display_name, email)";

type BookingRow = Booking & {
  room: { id: string; name: string; color: string | null } | null;
  roomType: { id: string; name: string } | null;
  professional: { id: string; display_name: string; email: string } | null;
};

function mapBookingRow(row: BookingRow): BookingDetailed {
  const { room, roomType, professional, ...booking } = row;
  return {
    ...booking,
    roomName: room?.name ?? "Sala removida",
    roomColor: room?.color ?? null,
    roomTypeName: roomType?.name ?? "Modalidade removida",
    professionalName: professional?.display_name ?? "Profissional",
    professionalEmail: professional?.email ?? "",
    // Trocas não exibem foto; a agenda busca os caminhos à parte.
    professionalAvatarPath: null,
  };
}

export function compatKey(roomId: string, roomTypeId: string): string {
  return `${roomId}|${roomTypeId}`;
}

export function buildCompatSet(
  compatibility: RoomTypeCompatibility[],
): Set<string> {
  return new Set(
    compatibility.map((c) => compatKey(c.room_id, c.room_type_id)),
  );
}

export interface CrossCompatibility {
  /** Os dois sentidos cabem: a troca pode ser aceita (neste critério). */
  compatible: boolean;
  /** A modalidade de `a` cabe na sala de `b`. */
  aTypeFitsInBRoom: boolean;
  /** A modalidade de `b` cabe na sala de `a`. */
  bTypeFitsInARoom: boolean;
}

/**
 * Compatibilidade cruzada da troca, espelhando a RPC accept_room_exchange:
 * a sala de cada reserva precisa aceitar a modalidade da outra.
 */
export function crossCompatibility(
  a: Pick<Booking, "room_id" | "room_type_id">,
  b: Pick<Booking, "room_id" | "room_type_id">,
  compatSet: Set<string>,
): CrossCompatibility {
  const aTypeFitsInBRoom = compatSet.has(compatKey(b.room_id, a.room_type_id));
  const bTypeFitsInARoom = compatSet.has(compatKey(a.room_id, b.room_type_id));
  return {
    compatible: aTypeFitsInBRoom && bTypeFitsInARoom,
    aTypeFitsInBRoom,
    bTypeFitsInARoom,
  };
}

export function isCrossCompatible(
  a: Pick<Booking, "room_id" | "room_type_id">,
  b: Pick<Booking, "room_id" | "room_type_id">,
  compatSet: Set<string>,
): boolean {
  return crossCompatibility(a, b, compatSet).compatible;
}

/**
 * Pedido pendente vencido: alguma reserva sumiu, foi cancelada, já
 * começou/passou ou mudou de dona. Aceitar não é mais possível (a RPC
 * barra); recusar/cancelar continua valendo para limpar a lista.
 * Não existe status "expirada" no banco — isto é só leitura da interface.
 */
export function isExchangeStale(
  exchange: ExchangeDetailed,
  now: Date = new Date(),
): boolean {
  return exchangeStaleReason(exchange, now) !== null;
}

export function exchangeStaleReason(
  exchange: ExchangeDetailed,
  now: Date = new Date(),
): string | null {
  if (exchange.status !== "pendente") return null;
  const { requesterBooking, targetBooking } = exchange;
  if (!requesterBooking || !targetBooking) {
    return "Uma das reservas não existe mais, então este pedido não pode mais ser aceito.";
  }
  if (
    requesterBooking.professional_id !== exchange.requester_id ||
    targetBooking.professional_id !== exchange.target_id
  ) {
    return "As reservas mudaram de dona desde o pedido, então ele não pode mais ser aceito.";
  }
  if (
    requesterBooking.status !== "confirmada" ||
    targetBooking.status !== "confirmada"
  ) {
    return "Uma das reservas foi cancelada, então este pedido não pode mais ser aceito.";
  }
  if (
    new Date(requesterBooking.starts_at).getTime() <= now.getTime() ||
    new Date(targetBooking.starts_at).getTime() <= now.getTime()
  ) {
    return "Uma das reservas já começou ou passou, então este pedido não pode mais ser aceito.";
  }
  return null;
}

async function fetchCompatibility(): Promise<{
  compatibility: RoomTypeCompatibility[];
  compatSet: Set<string>;
}> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("room_type_compatibility")
    .select("*");
  if (error) throw new ExchangeError(traduzErroTroca(error));
  const compatibility = (data as RoomTypeCompatibility[] | null) ?? [];
  return { compatibility, compatSet: buildCompatSet(compatibility) };
}

/**
 * Trocas visíveis para quem está logado (envolvidos ou administração,
 * pela RLS), mais recentes primeiro, com as duas reservas detalhadas —
 * qualquer status/data, para o histórico e os vencidos fazerem sentido.
 */
export async function fetchExchanges(): Promise<ExchangesData> {
  const client = requireSupabase();
  const [exchangesRes, compat] = await Promise.all([
    client
      .from("room_exchanges")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    fetchCompatibility(),
  ]);
  if (exchangesRes.error) {
    throw new ExchangeError(traduzErroTroca(exchangesRes.error));
  }
  const rows = (exchangesRes.data as RoomExchange[] | null) ?? [];
  if (rows.length === 0) {
    return { exchanges: [], ...compat };
  }

  const bookingIds = [
    ...new Set(
      rows.flatMap((row) => [row.requester_booking_id, row.target_booking_id]),
    ),
  ];
  const profileIds = [
    ...new Set(rows.flatMap((row) => [row.requester_id, row.target_id])),
  ];
  const [bookingsRes, profilesRes] = await Promise.all([
    client
      .from("bookings")
      .select(BOOKING_DETAILED_SELECT)
      .in("id", bookingIds),
    client
      .from("profiles")
      .select("id, display_name")
      .in("id", profileIds),
  ]);
  if (bookingsRes.error) {
    throw new ExchangeError(traduzErroTroca(bookingsRes.error));
  }
  if (profilesRes.error) {
    throw new ExchangeError(traduzErroTroca(profilesRes.error));
  }

  const bookingById = new Map(
    ((bookingsRes.data as BookingRow[] | null) ?? []).map((row) => [
      row.id,
      mapBookingRow(row),
    ]),
  );
  const nameById = new Map(
    (
      (profilesRes.data as { id: string; display_name: string }[] | null) ??
      []
    ).map((profile) => [profile.id, profile.display_name]),
  );

  const exchanges: ExchangeDetailed[] = rows.map((row) => {
    const requesterBooking = bookingById.get(row.requester_booking_id) ?? null;
    const targetBooking = bookingById.get(row.target_booking_id) ?? null;
    return {
      ...row,
      requesterBooking,
      targetBooking,
      requesterName:
        nameById.get(row.requester_id) ??
        requesterBooking?.professionalName ??
        "Profissional",
      targetName:
        nameById.get(row.target_id) ??
        targetBooking?.professionalName ??
        "Profissional",
    };
  });

  return { exchanges, ...compat };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Candidatas a troca para a minha reserva: reservas futuras confirmadas
 * de outras pessoas (a RLS de insert exige alvo confirmado de outra
 * pessoa; futuro é exigência do aceite, então a tela só oferece futuras),
 * compatibilidades e pedidos pendentes já envolvendo a minha reserva.
 */
export async function fetchExchangeCandidates(
  myBookingId: string,
  myId: string,
): Promise<ExchangeCandidatesData> {
  const client = requireSupabase();
  if (!UUID_RE.test(myBookingId)) {
    throw new ExchangeError(
      "Esta reserva não foi encontrada — ela pode já ter sido alterada. Volte à agenda e confira.",
    );
  }
  const nowIso = new Date().toISOString();
  const [myRes, candidatesRes, pendingRes, compat] = await Promise.all([
    client
      .from("bookings")
      .select(BOOKING_DETAILED_SELECT)
      .eq("id", myBookingId)
      .maybeSingle(),
    client
      .from("bookings")
      .select(BOOKING_DETAILED_SELECT)
      .eq("status", "confirmada")
      .neq("professional_id", myId)
      .gt("starts_at", nowIso)
      .order("starts_at")
      .limit(100),
    client
      .from("room_exchanges")
      .select("*")
      .eq("status", "pendente")
      .or(
        `requester_booking_id.eq.${myBookingId},target_booking_id.eq.${myBookingId}`,
      ),
    fetchCompatibility(),
  ]);
  for (const res of [myRes, candidatesRes, pendingRes]) {
    if (res.error) throw new ExchangeError(traduzErroTroca(res.error));
  }

  return {
    myBooking: myRes.data ? mapBookingRow(myRes.data as BookingRow) : null,
    candidates: ((candidatesRes.data as BookingRow[] | null) ?? []).map(
      mapBookingRow,
    ),
    pendingPairs: (pendingRes.data as RoomExchange[] | null) ?? [],
    ...compat,
  };
}

/**
 * Cria o pedido de troca por insert direto (a RLS valida donas e status;
 * o trigger do banco avisa a destinatária). Nada muda nas reservas até
 * ela aceitar.
 */
export async function createExchangeRequest(input: {
  requesterBooking: Pick<Booking, "id">;
  targetBooking: Pick<Booking, "id" | "professional_id">;
  requesterId: string;
  message?: string;
}): Promise<RoomExchange> {
  const client = requireSupabase();
  const message = input.message?.trim();
  const { data, error } = await client
    .from("room_exchanges")
    .insert({
      requester_booking_id: input.requesterBooking.id,
      target_booking_id: input.targetBooking.id,
      requester_id: input.requesterId,
      target_id: input.targetBooking.professional_id,
      status: "pendente",
      message: message ? message : null,
    })
    .select("*")
    .single();
  if (error) throw new ExchangeError(traduzErroTroca(error));
  return data as RoomExchange;
}

async function callExchangeRpc(
  fn: "accept_room_exchange" | "reject_room_exchange" | "cancel_room_exchange",
  exchangeId: string,
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc(fn, { p_exchange_id: exchangeId });
  if (error) throw new ExchangeError(traduzErroTroca(error));
}

/** Aceita: troca as salas das duas reservas na hora (transacional). */
export function acceptExchange(exchangeId: string): Promise<void> {
  return callExchangeRpc("accept_room_exchange", exchangeId);
}

/** Recusa: nada muda nas reservas; quem pediu é avisada. */
export function rejectExchange(exchangeId: string): Promise<void> {
  return callExchangeRpc("reject_room_exchange", exchangeId);
}

/** Cancela o próprio pedido pendente; a destinatária é avisada. */
export function cancelExchange(exchangeId: string): Promise<void> {
  return callExchangeRpc("cancel_room_exchange", exchangeId);
}

/** Avisos de quem está logado (a RLS só entrega os próprios). */
export async function fetchNotifications(
  limit = 50,
): Promise<AppNotification[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new ExchangeError(traduzErroTroca(error));
  return (data as AppNotification[] | null) ?? [];
}

/** Marca um aviso como lido (o guard do banco só permite mexer em read_at). */
export async function markNotificationRead(id: string): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error) throw new ExchangeError(traduzErroTroca(error));
  if (!data || data.length === 0) {
    throw new ExchangeError(
      "Este aviso não foi encontrado para a sua conta. Atualize a lista.",
    );
  }
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw new ExchangeError(traduzErroTroca(error));
}

export async function countUnreadNotifications(
  userId: string,
): Promise<number> {
  const client = requireSupabase();
  const { count, error } = await client
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw new ExchangeError(traduzErroTroca(error));
  return count ?? 0;
}
