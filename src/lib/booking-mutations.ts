import type { DayKey } from "./dates";
import { supabase } from "./supabase";
import type { Booking, SeriesFrequency } from "./types";

/**
 * Mutações de reserva (fase 4): criar, editar, cancelar, série recorrente.
 *
 * Quem manda é o banco: exclusion anti-conflito, compatibilidade
 * sala×modalidade, bloqueio e RLS são validados no servidor. Aqui só
 * chamamos insert/update/RPC com tipos e traduzimos o erro para pt-BR
 * amigável, sem vazar mensagem crua do PostgreSQL.
 * Nenhum dado de paciente existe nestas chamadas, por desenho.
 */

export interface BookingInput {
  roomId: string;
  roomTypeId: string;
  /** Profissional responsável (a própria pessoa; admin pode escolher outra). */
  professionalId: string;
  /** Instantes UTC (ISO) já convertidos do horário local da clínica. */
  startsAt: string;
  endsAt: string;
}

export interface SeriesInput {
  roomId: string;
  roomTypeId: string;
  professionalId: string;
  frequency: SeriesFrequency;
  /** Primeira ocorrência (YYYY-MM-DD no fuso da clínica). */
  startsOn: DayKey;
  /** Última data possível, inclusive (YYYY-MM-DD). */
  endsOn: DayKey;
  /** Hora local da clínica, "HH:MM". */
  startTime: string;
  endTime: string;
}

export interface SeriesConflict {
  date: DayKey;
  reason: string;
}

export interface SeriesResult {
  seriesId: string;
  created: DayKey[];
  conflicts: SeriesConflict[];
  createdCount: number;
  conflictCount: number;
}

/** Erro de reserva já traduzido, pronto para mostrar na tela. */
export class BookingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BookingError";
  }
}

interface SupabaseErrorLike {
  message?: unknown;
  code?: unknown;
  details?: unknown;
}

/**
 * Traduz erros do Supabase/PostgreSQL para pt-BR.
 * As mensagens dos triggers/RPCs já nascem em pt-BR no banco; aqui elas são
 * reconhecidas e devolvidas numa forma curta e acionável. Erro desconhecido
 * vira uma frase genérica — nunca a mensagem crua.
 */
export function traduzErroReserva(error: unknown): string {
  if (error instanceof BookingError) return error.message;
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
    return "Sem conexão com o servidor. Verifique a internet e tente de novo — seu preenchimento continua aqui.";
  }
  // Exclusion constraint (reserva × reserva) e trigger de bloqueio (23P01).
  if (
    code === "23P01" ||
    m.includes("exclusion") ||
    m.includes("bookings_room_no_overlap") ||
    m.includes("conflicting key")
  ) {
    return m.includes("bloqueada") || m.includes("bloqueio")
      ? "A sala está bloqueada neste horário. Escolha outro horário ou outra sala."
      : "Este horário acabou de ser ocupado nesta sala. Escolha outro horário ou outra sala.";
  }
  if (m.includes("bloqueada neste horário")) {
    return "A sala está bloqueada neste horário. Escolha outro horário ou outra sala.";
  }
  if (m.includes("não é compatível")) {
    return "Esta sala não atende a modalidade escolhida. Escolha outra sala ou outra modalidade.";
  }
  if (m.includes("sala está inativa") || m.includes("sala inexistente")) {
    return "Esta sala não está mais disponível para reservas. Escolha outra sala.";
  }
  if (m.includes("modalidade está inativa") || m.includes("modalidade inexistente")) {
    return "Esta modalidade não está mais disponível. Escolha outra modalidade.";
  }
  if (m.includes("profissional inativo") || m.includes("profissional inexistente")) {
    return "A profissional escolhida não está ativa e não pode receber reservas.";
  }
  if (m.includes("não encontrada") || code === "P0002") {
    return "Esta reserva não foi encontrada — ela pode já ter sido alterada. Volte à agenda e confira.";
  }
  if (
    code === "42501" ||
    m.includes("row-level security") ||
    m.includes("permission denied") ||
    m.includes("só a admin") ||
    m.includes("só o dono") ||
    m.includes("não é permitido alterar") ||
    m.includes("perfil ativo") ||
    m.includes("estar logado")
  ) {
    return "Sua conta não tem permissão para fazer isso nesta reserva. Se precisar, fale com a administração.";
  }
  if (m.includes("jwt") || m.includes("unauthorized") || m.includes("token")) {
    return "Sua sessão expirou. Saia e entre de novo.";
  }
  if (m.includes("data final da série")) {
    return "A data de término da repetição é anterior à data inicial. Ajuste as datas.";
  }
  if (m.includes("horário final precisa")) {
    return "O horário final precisa ser depois do inicial.";
  }
  if (m.includes("máximo 2 anos") || m.includes("ocorrências demais")) {
    return "A repetição ficou longa demais. Encurte o período e crie o restante depois.";
  }
  if (m.includes("frequência inválida")) {
    return "Frequência inválida: escolha semanal ou quinzenal.";
  }
  if (code === "23514" || code === "23503" || code === "23505") {
    return "O servidor recusou estes dados. Confira sala, modalidade e horários e tente de novo.";
  }
  return "Não foi possível concluir agora. Confira os dados e tente de novo em instantes.";
}

function requireSupabase() {
  if (!supabase) throw new BookingError("Supabase não configurado.");
  return supabase;
}

/** Busca uma reserva pelo id (para pré-preencher a edição). */
export async function fetchBooking(id: string): Promise<Booking> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("bookings")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new BookingError(traduzErroReserva(error));
  if (!data) {
    throw new BookingError(
      "Esta reserva não foi encontrada — ela pode já ter sido alterada. Volte à agenda e confira.",
    );
  }
  return data as Booking;
}

/** Cria uma reserva avulsa. `createdBy` é sempre quem está logado (RLS). */
export async function createBooking(
  input: BookingInput,
  createdBy: string,
): Promise<Booking> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("bookings")
    .insert({
      room_id: input.roomId,
      room_type_id: input.roomTypeId,
      professional_id: input.professionalId,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      status: "confirmada",
      created_by: createdBy,
    })
    .select("*")
    .single();
  if (error) throw new BookingError(traduzErroReserva(error));
  return data as Booking;
}

/**
 * Edita uma reserva. Trocar a profissional só funciona para a admin
 * (trigger guard_booking_update + RLS); para a dona, o campo vai igual.
 */
export async function updateBooking(
  id: string,
  input: BookingInput,
): Promise<Booking> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("bookings")
    .update({
      room_id: input.roomId,
      room_type_id: input.roomTypeId,
      professional_id: input.professionalId,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
    })
    .eq("id", id)
    .select("*");
  if (error) throw new BookingError(traduzErroReserva(error));
  const rows = (data as Booking[] | null) ?? [];
  if (rows.length === 0) {
    // RLS barrou sem erro: não é dona nem admin (ou já foi alterada).
    throw new BookingError(
      "Sua conta não tem permissão para editar esta reserva. Se precisar, fale com a administração.",
    );
  }
  return rows[0];
}

/** Cancela uma reserva (status, nunca delete — o horário é liberado). */
export async function cancelBooking(id: string): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("bookings")
    .update({ status: "cancelada" })
    .eq("id", id)
    .eq("status", "confirmada")
    .select("id");
  if (error) throw new BookingError(traduzErroReserva(error));
  if (!data || data.length === 0) {
    throw new BookingError(
      "Não foi possível cancelar: a reserva já estava cancelada ou sua conta não tem permissão para isso.",
    );
  }
}

/**
 * Cria a série recorrente pela RPC transacional do banco.
 * Conflito numa data não derruba a série: a data volta em `conflicts`.
 * Se todas conflitam, a série existe com zero ocorrências — quem chama
 * deve avisar e pode oferecer cancelar a série vazia.
 */
export async function createBookingSeries(
  input: SeriesInput,
): Promise<SeriesResult> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("create_booking_series", {
    p_room_id: input.roomId,
    p_room_type_id: input.roomTypeId,
    p_frequency: input.frequency,
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn,
    p_start_time: input.startTime,
    p_end_time: input.endTime,
    p_professional_id: input.professionalId,
  });
  if (error) throw new BookingError(traduzErroReserva(error));
  const raw = (data ?? {}) as {
    series_id?: unknown;
    created?: unknown;
    conflicts?: unknown;
    created_count?: unknown;
    conflict_count?: unknown;
  };
  const created = Array.isArray(raw.created)
    ? raw.created.filter((d): d is string => typeof d === "string")
    : [];
  const conflicts: SeriesConflict[] = Array.isArray(raw.conflicts)
    ? raw.conflicts
        .filter(
          (c): c is { date: string; reason?: unknown } =>
            typeof c === "object" &&
            c !== null &&
            typeof (c as { date?: unknown }).date === "string",
        )
        .map((c) => ({
          date: c.date,
          reason:
            typeof c.reason === "string" && c.reason
              ? c.reason
              : "Sala ocupada ou bloqueada neste horário.",
        }))
    : [];
  return {
    seriesId: typeof raw.series_id === "string" ? raw.series_id : "",
    created,
    conflicts,
    createdCount:
      typeof raw.created_count === "number" ? raw.created_count : created.length,
    conflictCount:
      typeof raw.conflict_count === "number"
        ? raw.conflict_count
        : conflicts.length,
  };
}

/**
 * Cancela a série a partir de `from` (inclusive); sem `from`, a partir de
 * hoje. Ocorrências anteriores a `from` e passadas ficam como estão, mas a
 * série em si é marcada como cancelada no banco. Retorna quantas ocorrências
 * confirmadas foram canceladas.
 */
export async function cancelBookingSeries(
  seriesId: string,
  from?: DayKey,
): Promise<number> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("cancel_booking_series", {
    p_series_id: seriesId,
    p_from: from ?? null,
  });
  if (error) throw new BookingError(traduzErroReserva(error));
  return typeof data === "number" ? data : 0;
}
