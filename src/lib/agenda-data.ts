import { fetchAvatarPaths } from "./avatar";
import { supabase } from "./supabase";
import type {
  Booking,
  Profile,
  Room,
  RoomBlock,
  RoomType,
  RoomTypeCompatibility,
} from "./types";

/**
 * Camada de dados da agenda: consultas tipadas ao Supabase (leitura).
 * Criar/editar/cancelar reserva vive em booking-mutations.ts (fase 4).
 * Nenhum dado de paciente existe nestas consultas, por desenho.
 */

export interface RoomWithTypes extends Room {
  /** Modalidades que a sala atende (compatibilidade definida pela admin). */
  roomTypes: RoomType[];
}

export interface BookingDetailed extends Booking {
  roomName: string;
  roomColor: string | null;
  roomTypeName: string;
  professionalName: string;
  professionalEmail: string;
  professionalAvatarPath: string | null;
}

export interface BlockDetailed extends RoomBlock {
  roomName: string;
}

export interface AgendaData {
  rooms: RoomWithTypes[];
  roomTypes: RoomType[];
  professionals: (Pick<Profile, "id" | "display_name" | "email" | "role"> & {
    avatar_path: string | null;
  })[];
  bookings: BookingDetailed[];
  blocks: BlockDetailed[];
}

/** Traduz erros do Supabase/rede para pt-BR, sem vazar mensagem crua. */
export function traduzErroDados(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : "";
  const m = message.toLowerCase();
  if (
    m.includes("network") ||
    m.includes("fetch") ||
    m.includes("failed to fetch") ||
    m.includes("timeout") ||
    m.includes("timed out")
  ) {
    return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
  }
  if (
    m.includes("permission denied") ||
    m.includes("row-level security") ||
    m.includes("rls") ||
    m.includes("42501")
  ) {
    return "Sua conta não tem permissão para ver estes dados. Fale com a administração.";
  }
  if (m.includes("jwt") || m.includes("token") || m.includes("unauthorized")) {
    return "Sua sessão expirou. Saia e entre de novo.";
  }
  if (m.includes("does not exist") || m.includes("schema cache")) {
    return "A estrutura do banco ainda não está pronta. Fale com a administração.";
  }
  return "Não foi possível carregar os dados agora. Tente de novo em instantes.";
}

type BookingRow = Booking & {
  room: { id: string; name: string; color: string | null } | null;
  roomType: { id: string; name: string } | null;
  professional: { id: string; display_name: string; email: string } | null;
};

type BlockRow = RoomBlock & {
  room: { id: string; name: string } | null;
};

/**
 * Busca tudo que as telas precisam para o intervalo [start, end):
 * salas ativas + compatibilidades, modalidades ativas, profissionais ativos,
 * reservas confirmadas que sobrepõem o intervalo e bloqueios idem.
 * Sobreposição (e não só "começa dentro") para reservas que cruzam a
 * meia-noite aparecerem no dia certo.
 */
export async function fetchAgendaData(
  start: Date,
  end: Date,
): Promise<AgendaData> {
  if (!supabase) throw new Error("Supabase não configurado.");
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const [roomsRes, typesRes, compatRes, profilesRes, bookingsRes, blocksRes] =
    await Promise.all([
      supabase
        .from("rooms")
        .select("*")
        .eq("is_active", true)
        .order("name"),
      supabase
        .from("room_types")
        .select("*")
        .eq("is_active", true)
        .order("sort_order"),
      supabase.from("room_type_compatibility").select("*"),
      supabase
        .from("profiles")
        .select("id, display_name, email, role")
        .eq("status", "ativo")
        .order("display_name"),
      supabase
        .from("bookings")
        .select(
          "*, room:rooms(id, name, color), roomType:room_types(id, name), professional:profiles!bookings_professional_id_fkey(id, display_name, email)",
        )
        .eq("status", "confirmada")
        .lt("starts_at", endIso)
        .gt("ends_at", startIso)
        .order("starts_at"),
      supabase
        .from("room_blocks")
        .select("*, room:rooms(id, name)")
        .lt("starts_at", endIso)
        .gt("ends_at", startIso)
        .order("starts_at"),
    ]);

  for (const res of [
    roomsRes,
    typesRes,
    compatRes,
    profilesRes,
    bookingsRes,
    blocksRes,
  ]) {
    if (res.error) throw res.error;
  }

  const roomTypes = (typesRes.data as RoomType[] | null) ?? [];
  const typeById = new Map(roomTypes.map((t) => [t.id, t]));
  const compat =
    (compatRes.data as RoomTypeCompatibility[] | null) ?? [];

  const rooms: RoomWithTypes[] = ((roomsRes.data as Room[] | null) ?? []).map(
    (room) => ({
      ...room,
      roomTypes: compat
        .filter((c) => c.room_id === room.id)
        .map((c) => typeById.get(c.room_type_id))
        .filter((t): t is RoomType => Boolean(t))
        .sort((a, b) => a.sort_order - b.sort_order),
    }),
  );

  // Fotos em consulta separada: sem a migration da foto, volta vazia e
  // a agenda segue com iniciais (nada quebra).
  const avatarPaths = await fetchAvatarPaths();

  const bookings: BookingDetailed[] = (
    (bookingsRes.data as BookingRow[] | null) ?? []
  ).map((row) => {
    const { room, roomType, professional, ...booking } = row;
    return {
      ...booking,
      roomName: room?.name ?? "Sala removida",
      roomColor: room?.color ?? null,
      roomTypeName: roomType?.name ?? "Modalidade removida",
      professionalName: professional?.display_name ?? "Profissional",
      professionalEmail: professional?.email ?? "",
      professionalAvatarPath: professional
        ? (avatarPaths.get(professional.id) ?? null)
        : null,
    };
  });

  const blocks: BlockDetailed[] = (
    (blocksRes.data as BlockRow[] | null) ?? []
  ).map((row) => {
    const { room, ...block } = row;
    return { ...block, roomName: room?.name ?? "Sala removida" };
  });

  return {
    rooms,
    roomTypes,
    professionals: (
      (profilesRes.data as AgendaData["professionals"] | null) ?? []
    ).map((professional) => ({
      ...professional,
      avatar_path: avatarPaths.get(professional.id) ?? null,
    })),
    bookings,
    blocks,
  };
}
