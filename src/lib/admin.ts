import { supabase } from "./supabase";
import {
  isAdminRole,
  type Profile,
  type ProfileStatus,
  type Room,
  type RoomBlock,
  type RoomType,
  type RoomTypeCompatibility,
  type UserRole,
} from "./types";

/**
 * Administração (fase 6): salas, modalidades, profissionais e bloqueios.
 *
 * Quem manda é o banco: as policies de RLS só deixam a admin ativa escrever
 * em rooms/room_types/room_type_compatibility/room_blocks/profiles, e os
 * triggers barram bloqueio sobre reserva confirmada. Aqui só chamamos
 * insert/update/delete tipados e traduzimos o erro para pt-BR acionável,
 * sem vazar mensagem crua do PostgreSQL.
 *
 * Criar conta de outra pessoa acontece pela Edge Function
 * `criar-profissional` (supabase/functions/): ela valida o JWT de uma
 * admin ativa e só então usa a chave secreta (service_role) no servidor —
 * a chave nunca entra no app. O perfil nasce pelo trigger handle_new_user.
 * Nenhum dado de paciente existe nestas chamadas, por desenho.
 */

export interface AdminRoom extends Room {
  /** Modalidades ligadas à sala (compatibilidade), incluindo inativas. */
  roomTypes: RoomType[];
  /** Reservas já registradas nesta sala (qualquer status/período). */
  totalBookings: number;
  /** Séries recorrentes já registradas nesta sala. */
  totalSeries: number;
  /** Reservas confirmadas futuras — desativar não cancela nenhuma. */
  futureBookings: number;
}

export interface AdminRoomType extends RoomType {
  /** Salas ligadas a esta modalidade. */
  roomCount: number;
  totalBookings: number;
  totalSeries: number;
  futureBookings: number;
}

export interface AdminProfile extends Profile {
  /** Reservas confirmadas futuras — inativar não cancela nenhuma. */
  futureBookings: number;
}

export interface AdminBlock extends RoomBlock {
  roomName: string;
  roomColor: string | null;
}

export interface AdminData {
  rooms: AdminRoom[];
  roomTypes: AdminRoomType[];
  profiles: AdminProfile[];
  /** Bloqueios atuais e futuros (ends_at > agora), do mais próximo ao mais distante. */
  blocks: AdminBlock[];
}

/** Erro de administração já traduzido, pronto para mostrar na tela. */
export class AdminError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminError";
  }
}

interface SupabaseErrorLike {
  message?: unknown;
  code?: unknown;
  details?: unknown;
}

/**
 * Traduz erros do Supabase/PostgreSQL para pt-BR.
 * `contexto` nomeia a entidade ("sala", "modalidade"...) para a mensagem de
 * nome duplicado/em uso ficar específica. Nunca devolve a mensagem crua.
 */
export function traduzErroAdmin(error: unknown, contexto = "registro"): string {
  if (error instanceof AdminError) return error.message;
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
  // Trigger validate_room_block: bloqueio não atropela reserva confirmada.
  if (
    m.includes("reserva confirmada nesta sala no período do bloqueio") ||
    (code === "23P01" && m.includes("bloqueio"))
  ) {
    return "Existe reserva confirmada nesta sala no período do bloqueio. Cancele ou troque a reserva antes de bloquear, ou escolha outro período.";
  }
  if (code === "23P01" || m.includes("exclusion")) {
    return "Este período conflita com uma reserva ou bloqueio existente. Confira a agenda e ajuste.";
  }
  // Unique: rooms.name, room_types.name, profiles.email (lower).
  if (code === "23505" || m.includes("duplicate key") || m.includes("unique")) {
    return contexto === "profissional"
      ? "Já existe um perfil com este e-mail."
      : `Já existe ${contexto === "sala" ? "uma sala" : contexto === "modalidade" ? "uma modalidade" : "um registro"} com este nome. Escolha outro nome.`;
  }
  // FK: restrict na exclusão (reservas/séries ligadas) ou referência que
  // sumiu entre a carga da tela e o salvar (sala/modalidade excluída).
  if (code === "23503" || m.includes("foreign key")) {
    if (contexto === "bloqueio") {
      return "Esta sala não existe mais no cadastro. Volte à lista, confira as salas e tente de novo.";
    }
    if (contexto === "compatibilidade") {
      return "Uma das modalidades escolhidas não existe mais no cadastro. Volte, confira as modalidades e tente de novo.";
    }
    return `Não dá para excluir: já existem reservas ou séries ligadas a ${contexto === "sala" ? "esta sala" : contexto === "modalidade" ? "esta modalidade" : "este registro"}. Desative em vez de excluir — o histórico fica preservado.`;
  }
  if (code === "23514" || m.includes("check constraint")) {
    return "O servidor recusou estes dados. Confira nome, capacidade e períodos e tente de novo.";
  }
  if (
    code === "42501" ||
    m.includes("row-level security") ||
    m.includes("permission denied") ||
    m.includes("perfil ativo")
  ) {
    return "Sua conta não tem permissão de administração para fazer isso. Se precisar, fale com a administração.";
  }
  if (m.includes("jwt") || m.includes("unauthorized") || m.includes("token")) {
    return "Sua sessão expirou. Saia e entre de novo.";
  }
  if (m.includes("does not exist") || m.includes("schema cache")) {
    return "A estrutura do banco ainda não está pronta. Fale com a administração.";
  }
  return "Não foi possível concluir agora. Confira os dados e tente de novo em instantes.";
}

function requireSupabase() {
  if (!supabase) throw new AdminError("Supabase não configurado.");
  return supabase;
}

type CountFilter = [column: string, value: string];

/** Contagem exata sem baixar linhas (head + count). */
async function countRows(
  table: "bookings" | "booking_series",
  filters: CountFilter[],
  futureConfirmedOnly: boolean,
): Promise<number> {
  const client = requireSupabase();
  let query = client.from(table).select("id", { count: "exact", head: true });
  for (const [column, value] of filters) query = query.eq(column, value);
  if (futureConfirmedOnly) {
    query = query
      .eq("status", "confirmada")
      .gt("starts_at", new Date().toISOString());
  }
  const { count, error } = await query;
  if (error) throw new AdminError(traduzErroAdmin(error));
  return count ?? 0;
}

/**
 * Busca tudo que a administração precisa: salas e modalidades (ativas e
 * inativas), compatibilidades, perfis (todos) e bloqueios atuais/futuros,
 * mais as contagens que decidem excluir × desativar.
 * A RLS garante que só admin ativa escreve; a leitura segue as policies
 * de usuário ativo (a tela é barrada antes para profissional).
 */
export async function fetchAdminData(): Promise<AdminData> {
  const client = requireSupabase();
  const nowIso = new Date().toISOString();

  const [roomsRes, typesRes, compatRes, profilesRes, blocksRes] =
    await Promise.all([
      client.from("rooms").select("*").order("name"),
      client.from("room_types").select("*").order("sort_order").order("name"),
      client.from("room_type_compatibility").select("*"),
      client.from("profiles").select("*").order("display_name"),
      client
        .from("room_blocks")
        .select("*, room:rooms(id, name, color)")
        .gt("ends_at", nowIso)
        .order("starts_at"),
    ]);

  for (const res of [roomsRes, typesRes, compatRes, profilesRes, blocksRes]) {
    if (res.error) throw new AdminError(traduzErroAdmin(res.error));
  }

  const roomTypes = (typesRes.data as RoomType[] | null) ?? [];
  const typeById = new Map(roomTypes.map((t) => [t.id, t]));
  const compat = (compatRes.data as RoomTypeCompatibility[] | null) ?? [];
  const rawRooms = (roomsRes.data as Room[] | null) ?? [];
  const rawProfiles = (profilesRes.data as Profile[] | null) ?? [];

  // Contagens de uso (excluir só sem uso; desativar avisa das futuras).
  const [roomCounts, typeCounts, profileFuture] = await Promise.all([
    Promise.all(
      rawRooms.map(async (room) => ({
        totalBookings: await countRows("bookings", [["room_id", room.id]], false),
        totalSeries: await countRows(
          "booking_series",
          [["room_id", room.id]],
          false,
        ),
        futureBookings: await countRows(
          "bookings",
          [["room_id", room.id]],
          true,
        ),
      })),
    ),
    Promise.all(
      roomTypes.map(async (type) => ({
        totalBookings: await countRows(
          "bookings",
          [["room_type_id", type.id]],
          false,
        ),
        totalSeries: await countRows(
          "booking_series",
          [["room_type_id", type.id]],
          false,
        ),
        futureBookings: await countRows(
          "bookings",
          [["room_type_id", type.id]],
          true,
        ),
      })),
    ),
    Promise.all(
      rawProfiles.map((profile) =>
        countRows("bookings", [["professional_id", profile.id]], true),
      ),
    ),
  ]);

  const rooms: AdminRoom[] = rawRooms.map((room, index) => ({
    ...room,
    roomTypes: compat
      .filter((c) => c.room_id === room.id)
      .map((c) => typeById.get(c.room_type_id))
      .filter((t): t is RoomType => Boolean(t))
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
    ...roomCounts[index],
  }));

  const adminTypes: AdminRoomType[] = roomTypes.map((type, index) => ({
    ...type,
    roomCount: compat.filter((c) => c.room_type_id === type.id).length,
    ...typeCounts[index],
  }));

  const profiles: AdminProfile[] = rawProfiles.map((profile, index) => ({
    ...profile,
    futureBookings: profileFuture[index],
  }));

  type BlockRow = RoomBlock & {
    room: { id: string; name: string; color: string | null } | null;
  };
  const blocks: AdminBlock[] = (
    (blocksRes.data as BlockRow[] | null) ?? []
  ).map((row) => {
    const { room, ...block } = row;
    return {
      ...block,
      roomName: room?.name ?? "Sala removida",
      roomColor: room?.color ?? null,
    };
  });

  return { rooms, roomTypes: adminTypes, profiles, blocks };
}

// ---------------------------------------------------------------------------
// Salas
// ---------------------------------------------------------------------------

export interface RoomInput {
  name: string;
  description: string | null;
  capacity: number | null;
  color: string | null;
  isActive: boolean;
  /** Modalidades compatíveis (room_type_compatibility). */
  roomTypeIds: string[];
}

function roomColumns(input: RoomInput) {
  return {
    name: input.name.trim(),
    description: input.description?.trim() ? input.description.trim() : null,
    capacity: input.capacity,
    color: input.color,
    is_active: input.isActive,
  };
}

/**
 * Cria a sala e liga as modalidades. Sem transação no cliente: se ligar as
 * modalidades falhar, tenta apagar a sala recém-criada para não deixar uma
 * sala órfã sem modalidade; se nem isso der, o erro diz o que aconteceu.
 */
export async function createRoom(input: RoomInput): Promise<Room> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("rooms")
    .insert(roomColumns(input))
    .select("*")
    .single();
  if (error) throw new AdminError(traduzErroAdmin(error, "sala"));
  const room = data as Room;

  if (input.roomTypeIds.length > 0) {
    const { error: compatError } = await client
      .from("room_type_compatibility")
      .insert(
        input.roomTypeIds.map((roomTypeId) => ({
          room_id: room.id,
          room_type_id: roomTypeId,
        })),
      );
    if (compatError) {
      const { error: rollbackError } = await client
        .from("rooms")
        .delete()
        .eq("id", room.id);
      throw new AdminError(
        rollbackError
          ? `A sala foi criada, mas não foi possível ligar as modalidades (${traduzErroAdmin(compatError, "compatibilidade")}) Volte à lista de salas, edite esta sala e ligue as modalidades por lá — não cadastre outra com o mesmo nome.`
          : traduzErroAdmin(compatError, "compatibilidade"),
      );
    }
  }
  return room;
}

/**
 * Edita a sala e sincroniza as modalidades (insere as novas, remove as
 * retiradas). A sala é atualizada primeiro; se a compatibilidade falhar, o
 * erro é devolvido e a tela recarrega para mostrar o estado real.
 */
export async function updateRoom(
  id: string,
  input: RoomInput,
  previousRoomTypeIds: string[],
): Promise<Room> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("rooms")
    .update(roomColumns(input))
    .eq("id", id)
    .select("*");
  if (error) throw new AdminError(traduzErroAdmin(error, "sala"));
  const rows = (data as Room[] | null) ?? [];
  if (rows.length === 0) {
    throw new AdminError(
      "Sua conta não tem permissão de administração para editar salas.",
    );
  }

  const added = input.roomTypeIds.filter(
    (typeId) => !previousRoomTypeIds.includes(typeId),
  );
  const removed = previousRoomTypeIds.filter(
    (typeId) => !input.roomTypeIds.includes(typeId),
  );

  if (added.length > 0) {
    const { error: insertError } = await client
      .from("room_type_compatibility")
      .insert(
        added.map((roomTypeId) => ({ room_id: id, room_type_id: roomTypeId })),
      );
    // 23505 aqui = modalidade já ligada (ex.: tentativa anterior salvou a
    // compatibilidade e falhou depois). É o estado desejado: segue o baile
    // em vez de mostrar erro de nome duplicado.
    if (insertError && insertError.code !== "23505") {
      throw new AdminError(traduzErroAdmin(insertError, "compatibilidade"));
    }
  }
  if (removed.length > 0) {
    const { error: deleteError } = await client
      .from("room_type_compatibility")
      .delete()
      .eq("room_id", id)
      .in("room_type_id", removed);
    if (deleteError) throw new AdminError(traduzErroAdmin(deleteError, "compatibilidade"));
  }
  return rows[0];
}

/**
 * Exclui a sala. Só deve ser oferecido sem reservas/séries ligadas: o FK
 * restrict do banco barra o resto (erro traduzido). Bloqueios e
 * compatibilidades da sala somem junto (cascade).
 */
export async function deleteRoom(id: string): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("rooms")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw new AdminError(traduzErroAdmin(error, "sala"));
  if (!data || data.length === 0) {
    throw new AdminError(
      "Sua conta não tem permissão de administração para excluir salas.",
    );
  }
}

// ---------------------------------------------------------------------------
// Modalidades
// ---------------------------------------------------------------------------

export interface RoomTypeInput {
  name: string;
  description: string | null;
  isActive: boolean;
}

export async function createRoomType(
  input: RoomTypeInput,
  nextSortOrder: number,
): Promise<RoomType> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("room_types")
    .insert({
      name: input.name.trim(),
      description: input.description?.trim() ? input.description.trim() : null,
      is_active: input.isActive,
      sort_order: nextSortOrder,
    })
    .select("*")
    .single();
  if (error) throw new AdminError(traduzErroAdmin(error, "modalidade"));
  return data as RoomType;
}

export async function updateRoomType(
  id: string,
  input: RoomTypeInput,
): Promise<RoomType> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("room_types")
    .update({
      name: input.name.trim(),
      description: input.description?.trim() ? input.description.trim() : null,
      is_active: input.isActive,
    })
    .eq("id", id)
    .select("*");
  if (error) throw new AdminError(traduzErroAdmin(error, "modalidade"));
  const rows = (data as RoomType[] | null) ?? [];
  if (rows.length === 0) {
    throw new AdminError(
      "Sua conta não tem permissão de administração para editar modalidades.",
    );
  }
  return rows[0];
}

/**
 * Exclui a modalidade. Só sem reservas/séries ligadas (FK restrict barra o
 * resto); as compatibilidades com salas somem junto (cascade).
 */
export async function deleteRoomType(id: string): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("room_types")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw new AdminError(traduzErroAdmin(error, "modalidade"));
  if (!data || data.length === 0) {
    throw new AdminError(
      "Sua conta não tem permissão de administração para excluir modalidades.",
    );
  }
}

// ---------------------------------------------------------------------------
// Profissionais (perfis já existentes — conta nasce no painel do Supabase)
// ---------------------------------------------------------------------------

export interface ProfileInput {
  displayName: string;
  role: UserRole;
  status: ProfileStatus;
}

/**
 * Proteções de papel/status, conferidas na UI antes de salvar:
 * - ninguém se rebaixa nem se desativa (evita se trancar para fora);
 * - o sistema nunca fica sem administração ativa (admin ou desenvolvedor).
 * Devolve a explicação em pt-BR, ou null se a mudança pode ir.
 */
export function validateProfileChange(
  profiles: Pick<Profile, "id" | "role" | "status">[],
  targetId: string,
  next: Pick<ProfileInput, "role" | "status">,
  currentUserId: string,
): string | null {
  const target = profiles.find((p) => p.id === targetId);
  if (!target) return "Este perfil não foi encontrado. Volte à lista e confira.";

  // Papel/status do desenvolvedor: só ele mesmo altera (o banco barra
  // também, via trigger). Promover alguém a desenvolvedor, idem.
  const current = profiles.find((p) => p.id === currentUserId);
  if (
    target.role === "desenvolvedor" &&
    targetId !== currentUserId &&
    (next.role !== target.role || next.status !== target.status)
  ) {
    return "Papel e status do desenvolvedor só ele mesmo altera.";
  }
  if (
    next.role === "desenvolvedor" &&
    target.role !== "desenvolvedor" &&
    current?.role !== "desenvolvedor"
  ) {
    return "Só o desenvolvedor pode promover alguém a desenvolvedor.";
  }

  // O desenvolvedor pode mudar o próprio papel/status (inclusive se
  // desativar), respeitada a proteção de última administração abaixo.
  if (targetId === currentUserId && target.role !== "desenvolvedor") {
    if (isAdminRole(target.role) && !isAdminRole(next.role)) {
      return "Você não pode tirar o próprio papel de administração. Peça para outra administração fazer isso, se houver.";
    }
    if (next.status !== "ativo") {
      return "Você não pode desativar a própria conta. Peça para outra administração fazer isso, se houver.";
    }
    return null;
  }

  const losesAdmin =
    isAdminRole(target.role) &&
    target.status === "ativo" &&
    (!isAdminRole(next.role) || next.status !== "ativo");
  if (losesAdmin) {
    const otherActiveAdmins = profiles.filter(
      (p) => p.id !== targetId && isAdminRole(p.role) && p.status === "ativo",
    ).length;
    if (otherActiveAdmins === 0) {
      return "Esta é a única administração ativa. Promova outra pessoa a administração antes de rebaixar ou desativar esta conta.";
    }
  }
  return null;
}

export interface NewProfessionalInput {
  displayName: string;
  email: string;
  role: UserRole;
  /** Senha inicial combinada com a profissional (ela troca no 1º acesso). */
  password: string;
}

/**
 * Cadastra uma profissional pelo app, via Edge Function
 * `criar-profissional`: o servidor confere que quem chama é administração ativa,
 * cria a conta no Auth (e-mail já confirmado) e o trigger cria o perfil.
 * Sem a função implantada, o erro diz exatamente o passo que falta.
 */
export async function createProfessional(
  input: NewProfessionalInput,
): Promise<Profile> {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke("criar-profissional", {
    body: {
      displayName: input.displayName.trim(),
      email: input.email.trim().toLowerCase(),
      role: input.role,
      password: input.password,
    },
  });
  if (error) {
    // A função devolve { error: "mensagem pt-BR" } no corpo; o invoke só
    // entrega o status, então lemos o corpo da resposta quando houver.
    let message: string | null = null;
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === "function") {
      try {
        const body = (await context.clone().json()) as { error?: unknown };
        if (typeof body.error === "string" && body.error) message = body.error;
      } catch {
        // Corpo não-JSON: cai nas traduções abaixo.
      }
    }
    if (message) throw new AdminError(message);
    const raw = error.message ?? "";
    if (/404|not found|failed to send/i.test(raw)) {
      throw new AdminError(
        "A função de cadastro ainda não foi implantada no Supabase. Implante supabase/functions/criar-profissional (passo a passo em docs/backend.md) e tente de novo.",
      );
    }
    throw new AdminError(traduzErroAdmin(error, "profissional"));
  }
  const profile = (data as { profile?: Profile } | null)?.profile;
  if (!profile) {
    throw new AdminError(
      "A conta foi criada, mas o perfil não voltou na resposta. Volte à lista e confira.",
    );
  }
  return profile;
}

/**
 * Atualiza nome/papel/status de um perfil. A policy profiles_update_admin
 * permite à admin ativa; e-mail não muda por aqui (é a identidade da conta
 * no Auth). Excluir perfil não é oferecido: inativar preserva o histórico.
 */
export async function updateProfile(
  id: string,
  input: ProfileInput,
): Promise<Profile> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("profiles")
    .update({
      display_name: input.displayName.trim(),
      role: input.role,
      status: input.status,
    })
    .eq("id", id)
    .select("*");
  if (error) throw new AdminError(traduzErroAdmin(error, "profissional"));
  const rows = (data as Profile[] | null) ?? [];
  if (rows.length === 0) {
    throw new AdminError(
      "Sua conta não tem permissão de administração para editar profissionais.",
    );
  }
  return rows[0];
}

// ---------------------------------------------------------------------------
// Bloqueios
// ---------------------------------------------------------------------------

export interface BlockInput {
  roomId: string;
  /** Instantes UTC (ISO) já convertidos do horário local da clínica. */
  startsAt: string;
  endsAt: string;
  reason: string | null;
}

/**
 * Cria um bloqueio. O trigger do banco barra bloqueio sobre reserva
 * confirmada (erro 23P01 traduzido) — bloqueio não atropela reserva.
 */
export async function createBlock(
  input: BlockInput,
  createdBy: string,
): Promise<RoomBlock> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("room_blocks")
    .insert({
      room_id: input.roomId,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      reason: input.reason?.trim() ? input.reason.trim() : null,
      created_by: createdBy,
    })
    .select("*")
    .single();
  if (error) throw new AdminError(traduzErroAdmin(error, "bloqueio"));
  return data as RoomBlock;
}

export async function deleteBlock(id: string): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("room_blocks")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw new AdminError(traduzErroAdmin(error, "bloqueio"));
  if (!data || data.length === 0) {
    throw new AdminError(
      "Sua conta não tem permissão de administração para remover bloqueios.",
    );
  }
}
