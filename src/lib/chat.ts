import { traduzErroDados } from "./agenda-data";
import { dayKeyOf, formatDayLong, formatTimeRange } from "./dates";
import { fetchAvatarPaths } from "./avatar";
import { supabase } from "./supabase";
import type { ChatMessage, Profile } from "./types";

/**
 * Chat da equipe (0.11.0): conversa da equipe + conversas diretas,
 * com Realtime. Citações e apagar a própria mensagem desde a 0.13.0
 * (migration 20261214111500). Estrutura pronta para o futuro pedido
 * de troca pelo chat (kind 'troca' + exchange_id) — ainda não
 * implementado. Foto pelo botão + desde a 0.14.0 (bucket privado
 * chat-fotos, leitura só de participantes). Card da minha próxima
 * reserva desde a 0.15.0 (kind 'reserva', payload montado no banco
 * pela RPC send_chat_booking_card). Nenhum dado de paciente.
 */

export const CHAT_PHOTOS_BUCKET = "chat-fotos";
/** Limite do bucket (migration 20261215210000): 25 MB por foto. */
export const CHAT_PHOTO_MAX_BYTES = 25 * 1024 * 1024;
export const CHAT_FILES_BUCKET = "chat-arquivos";
/** Limite do bucket chat-arquivos (migration 0.29.0): 10 MB. */
export const CHAT_FILE_MAX_BYTES = 10 * 1024 * 1024;
/** Executáveis/scripts barrados no app e no bucket (mime). */
export const CHAT_FILE_BLOCKED_EXTENSIONS = [
  "exe","msi","bat","cmd","sh","apk","ipa","dmg","pkg","deb","rpm",
  "com","scr","ps1","vbs","js","mjs","jar","dll","so",
];

export interface ChatPerson {
  id: string;
  display_name: string;
  role: Profile["role"];
  status: Profile["status"];
  avatar_path: string | null;
}

/** Perfil completo da tela própria (1.8.0): inclui o e-mail. */
export interface ChatPersonProfile extends ChatPerson {
  email: string;
}

/** Resumo da mensagem citada, para exibir acima do corpo. */
export interface ChatQuotedMessage {
  id: string;
  sender_id: string;
  senderName: string;
  senderRole: Profile["role"];
  /** null quando a citada foi apagada ou é só foto. */
  body: string | null;
  deleted_at: string | null;
  /** true quando a citada tem foto (resumo mostra "Foto"). */
  hasPhoto: boolean;
  /** Nome do arquivo citado (0.29.0), se houver. */
  fileName: string | null;
}

export interface ChatMessageDetailed extends ChatMessage {
  senderName: string;
  senderRole: Profile["role"];
  senderAvatarPath: string | null;
  quoted: ChatQuotedMessage | null;
  /**
   * Campos só do cliente (envio otimista, 0.25.0): nunca vêm do banco.
   * clientId é a identidade estável da bolha desde o toque em enviar
   * até a reconciliação com a linha real (e o eco do Realtime), para
   * ela não remontar nem duplicar. deliveryState ausente = entregue
   * ao servidor; "enviando" mostra o relógio e "falhou" oferece
   * tentar de novo sem perder o texto/foto.
   */
  clientId?: string;
  deliveryState?: "enviando" | "falhou";
  /** URI local da foto ainda não confirmada pelo servidor. */
  localPhotoUri?: string;
  /** Progresso do upload do anexo (0–100), só enquanto envia. */
  uploadProgress?: number;
}

/** Dados do card de reserva (payload montado no banco, 0.15.0). */
export interface ChatBookingCard {
  bookingId: string;
  professionalName: string;
  roomName: string;
  roomTypeName: string | null;
  startsAt: string;
  endsAt: string;
}

/** Lê o card do payload da mensagem; null se não for card válido. */
export function bookingCardFromMessage(
  message: Pick<ChatMessage, "kind" | "payload" | "deleted_at">,
): ChatBookingCard | null {
  if (message.kind !== "reserva" || message.deleted_at) return null;
  const payload = message.payload ?? {};
  const bookingId = payload.booking_id;
  const professionalName = payload.professional_name;
  const roomName = payload.room_name;
  const startsAt = payload.starts_at;
  const endsAt = payload.ends_at;
  if (
    typeof bookingId !== "string" ||
    typeof professionalName !== "string" ||
    typeof roomName !== "string" ||
    typeof startsAt !== "string" ||
    typeof endsAt !== "string"
  ) {
    return null;
  }
  return {
    bookingId,
    professionalName,
    roomName,
    roomTypeName:
      typeof payload.room_type_name === "string"
        ? payload.room_type_name
        : null,
    startsAt,
    endsAt,
  };
}

/** Card como texto (copiar, resumo da citação). */
export function bookingCardText(card: ChatBookingCard): string {
  const day = formatDayLong(dayKeyOf(new Date(card.startsAt)));
  const time = formatTimeRange(card.startsAt, card.endsAt);
  const type = card.roomTypeName ? ` (${card.roomTypeName})` : "";
  return `Reserva de ${card.professionalName}: ${card.roomName}${type}, ${day}, ${time}.`;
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
    m.includes("send_chat_booking_card") ||
    m.includes("clear_chat_conversation") ||
    m.includes("cleared_at") ||
    m.includes("reply_to_id") ||
    m.includes("deleted_at") ||
    m.includes("attachment_path") ||
    m.includes("chat-fotos") ||
    m.includes("bucket not found") ||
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
    return `O chat ainda não foi ativado no banco (ou o cache do Supabase não recarregou). Rode a última migration do chat no SQL Editor — a última migration do chat em supabase/migrations/ — e tente de novo.${suffix}`;
  }
  return `${traduzErroDados(error)}${suffix}`;
}

export async function fetchChatPeople(): Promise<ChatPerson[]> {
  const client = requireSupabase();
  // Pessoas e caminhos de foto em paralelo (1.16.0): antes a segunda
  // consulta só começava quando a primeira terminava.
  const [{ data, error }, avatarPaths] = await Promise.all([
    client
      .from("profiles")
      .select("id, display_name, role, status")
      .eq("status", "ativo")
      .order("display_name"),
    fetchAvatarPaths(),
  ]);
  if (error) throw error;
  return ((data as ChatPerson[] | null) ?? []).map((person) => ({
    ...person,
    avatar_path: avatarPaths.get(person.id) ?? null,
  }));
}

/** Perfil público de uma pessoa do chat (sem email: ele só aparece na administração). */
export async function fetchChatPerson(
  personId: string,
): Promise<ChatPerson | null> {
  const client = requireSupabase();
  const [{ data, error }, avatarPaths] = await Promise.all([
    client
      .from("profiles")
      .select("id, display_name, role, status")
      .eq("id", personId)
      .maybeSingle(),
    fetchAvatarPaths(),
  ]);
  if (error) throw error;
  if (!data) return null;
  const person = data as Omit<ChatPerson, "avatar_path">;
  return { ...person, avatar_path: avatarPaths.get(person.id) ?? null };
}

/**
 * Perfil completo para a tela própria de perfil (1.8.0, igual ao
 * WhatsApp): foto, nome, e-mail, papel e status. O bottom sheet do
 * toque na mensagem do grupo continua com fetchChatPerson, sem e-mail.
 */
export async function fetchChatPersonProfile(
  personId: string,
): Promise<ChatPersonProfile | null> {
  const client = requireSupabase();
  const [{ data, error }, avatarPaths] = await Promise.all([
    client
      .from("profiles")
      .select("id, display_name, email, role, status")
      .eq("id", personId)
      .maybeSingle(),
    fetchAvatarPaths(),
  ]);
  if (error) throw error;
  if (!data) return null;
  const person = data as Omit<ChatPersonProfile, "avatar_path">;
  return { ...person, avatar_path: avatarPaths.get(person.id) ?? null };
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

/** Perfil do grupo da equipe (1.11.0), igual ao WhatsApp. */
export interface GroupProfile {
  name: string;
  description: string | null;
  avatar_path: string | null;
}

export const DEFAULT_GROUP_NAME = "Equipe da clínica";

/**
 * Nome/foto/descrição do grupo. Sem a migration do perfil do grupo,
 * degrada para o padrão de sempre — nada quebra.
 */
export async function fetchGroupProfile(): Promise<GroupProfile> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("chat_conversations")
    .select("name, description, avatar_path")
    .eq("kind", "equipe")
    .maybeSingle();
  if (error || !data) {
    return { name: DEFAULT_GROUP_NAME, description: null, avatar_path: null };
  }
  const row = data as {
    name: string | null;
    description: string | null;
    avatar_path: string | null;
  };
  return {
    name: row.name?.trim() ? row.name : DEFAULT_GROUP_NAME,
    description: row.description,
    avatar_path: row.avatar_path,
  };
}

/**
 * Edita o perfil do grupo (só admin/desenvolvedor — a RPC confere
 * is_admin() no banco). pAvatarPath: null mantém, "" remove.
 */
export async function updateGroupProfile(input: {
  name: string;
  description: string | null;
  avatarPath: string | null;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc("update_team_group_profile", {
    p_name: input.name,
    p_description: input.description,
    p_avatar_path: input.avatarPath,
  });
  if (error) throw error;
}

type QuotedRow = {
  id: string;
  sender_id: string;
  kind?: ChatMessage["kind"];
  payload?: Record<string, unknown>;
  body: string | null;
  deleted_at: string | null;
  attachment_path?: string | null;
  file_name?: string | null;
  sender: { display_name: string; role: Profile["role"] } | null;
};

type MessageRow = ChatMessage & {
  sender: { display_name: string; role: Profile["role"] } | null;
  quoted?: QuotedRow | null;
};

const MESSAGE_SELECT =
  "*, sender:profiles!chat_messages_sender_id_fkey(display_name, role), " +
  "quoted:chat_messages!chat_messages_reply_to_id_fkey(" +
  "id, sender_id, kind, payload, body, deleted_at, attachment_path, file_name, " +
  "sender:profiles!chat_messages_sender_id_fkey(display_name, role))";
const MESSAGE_SELECT_SEM_CITACAO =
  "*, sender:profiles!chat_messages_sender_id_fkey(display_name, role)";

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
    attachment_path: message.attachment_path ?? null,
    attachment_width: message.attachment_width ?? null,
    attachment_height: message.attachment_height ?? null,
    file_name: message.file_name ?? null,
    file_mime_type: message.file_mime_type ?? null,
    file_size: message.file_size ?? null,
    senderName: sender?.display_name ?? "Profissional",
    senderRole: sender?.role ?? "profissional",
    senderAvatarPath: avatarPaths.get(message.sender_id) ?? null,
    quoted: quoted
      ? {
          id: quoted.id,
          sender_id: quoted.sender_id,
          senderName: quoted.sender?.display_name ?? "Profissional",
          senderRole: quoted.sender?.role ?? "profissional",
          body: quoted.deleted_at
            ? null
            : (quoted.body ??
              (() => {
                const card = bookingCardFromMessage({
                  kind: quoted.kind ?? "texto",
                  payload: quoted.payload ?? {},
                  deleted_at: quoted.deleted_at,
                });
                return card ? bookingCardText(card) : null;
              })()),
          deleted_at: quoted.deleted_at ?? null,
          hasPhoto:
            Boolean(quoted.attachment_path) &&
            !quoted.file_name &&
            !quoted.deleted_at,
          fileName: quoted.deleted_at ? null : (quoted.file_name ?? null),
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
    senderRole: message.senderRole ?? "profissional",
    body: message.deleted_at
      ? null
      : (message.body ??
        (() => {
          const card = bookingCardFromMessage(message);
          return card ? bookingCardText(card) : null;
        })()),
    deleted_at: message.deleted_at,
    hasPhoto:
      Boolean(message.attachment_path) &&
      !message.file_name &&
      !message.deleted_at,
    fileName: message.deleted_at ? null : message.file_name,
  };
}

export async function fetchChatMessages(
  conversationId: string,
  limit = 200,
  before?: { created_at: string; id: string },
  // Marco do "limpar conversa" (0.30.0): só mensagens depois dele
  // aparecem para mim; as anteriores continuam no servidor e para
  // os outros participantes.
  clearedAt?: string | null,
): Promise<ChatMessageDetailed[]> {
  const client = requireSupabase();
  const run = async (select: string) => {
    let query = client
      .from("chat_messages")
      .select(select)
      .eq("conversation_id", conversationId);
    if (clearedAt) query = query.gt("created_at", clearedAt);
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
  // Mensagens e caminhos de foto ao mesmo tempo (1.16.0): abrir a
  // conversa não espera uma consulta terminar para começar a outra.
  const avatarPathsPromise = fetchAvatarPaths();
  let { data, error } = await run(MESSAGE_SELECT);
  if (error && isChatMigrationMissing(error)) {
    // Migration das citações ainda não rodou: o chat abre sem citação
    // embutida em vez de quebrar; citar/apagar avisam o caminho.
    ({ data, error } = await run(MESSAGE_SELECT_SEM_CITACAO));
  }
  if (error) throw error;
  const avatarPaths = await avatarPathsPromise;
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
  const [{ data, error }, avatarPaths] = await Promise.all([
    client
      .from("chat_messages")
      .select(MESSAGE_SELECT)
      .eq("id", messageId)
      .maybeSingle(),
    fetchAvatarPaths(),
  ]);
  if (error) throw error;
  if (!data) return null;
  return detailed(data as unknown as MessageRow, avatarPaths);
}

export interface ChatPhotoAttachment {
  path: string;
  width: number;
  height: number;
}
export interface ChatFileAttachment {
  path: string;
  name: string;
  mimeType: string;
  size: number;
}

export async function sendChatMessage(
  conversationId: string,
  senderId: string,
  body: string,
  replyToId?: string | null,
  attachment?: ChatPhotoAttachment | ChatFileAttachment | null,
): Promise<ChatMessageDetailed> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      kind: "texto",
      // Foto sem legenda: body null (a check do banco aceita quando
      // há anexo). Só manda colunas novas quando usadas, para o
      // texto puro seguir funcionando antes das migrations.
      body: body.trim() ? body.trim() : null,
      ...(replyToId ? { reply_to_id: replyToId } : {}),
      ...(attachment && "width" in attachment
        ? {
            attachment_path: attachment.path,
            attachment_width: attachment.width,
            attachment_height: attachment.height,
          }
        : attachment
          ? {
              attachment_path: attachment.path,
              file_name: attachment.name,
              file_mime_type: attachment.mimeType,
              file_size: attachment.size,
            }
          : {}),
    })
    // O retorno do insert NUNCA pede o embed autorreferente da citada:
    // se o PostgREST não resolver essa relação no returning, o insert
    // inteiro falha e a mensagem com citação não envia (0.13.0). Quem
    // chama já tem a citada carregada e completa a bolha localmente;
    // a busca do histórico continua trazendo o resumo embutido.
    .select(MESSAGE_SELECT_SEM_CITACAO)
    .single();
  if (error) throw error;
  // Sem fetchAvatarPaths aqui (0.25.0): era uma segunda ida ao
  // servidor no caminho do envio, só para preencher avatar/nome de
  // quem acabou de enviar — a tela já tem os dois e completa a bolha
  // otimista localmente. O retorno traz senderName do embed e
  // senderAvatarPath null; quem chama preserva o avatar local.
  return detailed(data as unknown as MessageRow, new Map());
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

/**
 * Sobe a foto para o bucket privado, na pasta da conversa e da
 * autora (<conversa>/<uid>/arquivo) — a RLS do Storage só aceita
 * esse formato de quem participa da conversa, e a leitura exige
 * uma mensagem viva apontando para o caminho.
 *
 * Sem base64 em JS (1.15.0): a bolha já aparece na hora com o
 * arquivo local e quem lê do disco é a rede nativa (FormData
 * { uri, name, type } por XHR PUT na URL assinada), igual ao
 * documento. Antes o picker codificava a foto inteira em base64,
 * a galeria lia o arquivo em base64 e o upload decodificava byte
 * a byte em JS — era essa a demora entre tirar a foto e ela
 * aparecer/enviar, não o aparelho. onProgress recebe 0–100.
 */
export async function uploadChatPhoto(
  conversationId: string,
  senderId: string,
  uri: string,
  mimeType: string,
  knownSize = 0,
  onProgress?: (percent: number) => void,
): Promise<string> {
  const client = requireSupabase();
  let size = knownSize;
  if (!size || size <= 0) {
    try {
      const FileSystem = await import("expo-file-system/legacy");
      const info = await FileSystem.getInfoAsync(uri);
      size = info.exists && !info.isDirectory ? info.size : 0;
    } catch {
      size = 0;
    }
  }
  if (size > CHAT_PHOTO_MAX_BYTES) {
    throw new Error("preparar foto: a foto passa do limite de 25 MB do chat");
  }
  const ext =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
        ? "webp"
        : "jpg";
  const path = `${conversationId}/${senderId}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}.${ext}`;
  const { data, error } = await client.storage
    .from(CHAT_PHOTOS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data?.signedUrl) {
    throw new Error(
      `subir foto: não deu para autorizar o upload (${error?.message ?? "sem URL assinada"})`,
    );
  }
  await putFileFormData(
    data.signedUrl,
    uri,
    `foto.${ext}`,
    mimeType,
    "subir foto",
    onProgress,
  );
  return path;
}

/** Remove a foto do Storage (melhor esforço: apagar mensagem, falha). */
export async function removeChatPhoto(path: string): Promise<void> {
  if (!supabase) return;
  await supabase.storage.from(CHAT_PHOTOS_BUCKET).remove([path]);
}

const photoUrlCache = new Map<string, { url: string; expiresAt: number }>();
const photoUrlPending = new Map<string, Promise<string | null>>();

/**
 * URL já assinada e ainda válida, sem esperar rede (1.16.0): a bolha
 * remontada (lista virtualizada) já nasce com a foto, sem piscar o
 * ícone enquanto uma promessa resolve. null = precisa assinar.
 */
export function peekSignedChatPhotoUrl(path: string): string | null {
  const cached = photoUrlCache.get(path);
  return cached && cached.expiresAt > Date.now() + 60_000
    ? cached.url
    : null;
}

/**
 * URL assinada (1 h) da foto da mensagem, com cache por caminho e
 * uma assinatura só por caminho mesmo com várias bolhas pedindo ao
 * mesmo tempo. A URL estável é o que deixa o cache de imagem do
 * aparelho (expo-image) reaproveitar a foto já baixada.
 */
export async function signedChatPhotoUrl(
  path: string,
): Promise<string | null> {
  const cached = peekSignedChatPhotoUrl(path);
  if (cached) return cached;
  const inFlight = photoUrlPending.get(path);
  if (inFlight) return inFlight;
  if (!supabase) return null;
  const client = supabase;
  const request = (async () => {
    const { data, error } = await client.storage
      .from(CHAT_PHOTOS_BUCKET)
      .createSignedUrl(path, 3600);
    if (error || !data?.signedUrl) return null;
    photoUrlCache.set(path, {
      url: data.signedUrl,
      expiresAt: Date.now() + 3600_000,
    });
    return data.signedUrl;
  })();
  photoUrlPending.set(path, request);
  try {
    return await request;
  } finally {
    photoUrlPending.delete(path);
  }
}

/** Extensão segura para o path (nome original fica só no metadado). */
export function chatFileExtension(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return /^[a-z0-9]{1,10}$/.test(ext) ? ext : "bin";
}

/**
 * Sobe o arquivo para o bucket privado chat-arquivos SEM ler bytes
 * em JS (0.29.3). Histórico no Expo Go Android dele: a API nova
 * (`new File(uri).arrayBuffer()`) reiniciava o app (0.29.0),
 * XMLHttpRequest sobre o uri do DocumentPicker falhava (0.29.1) e
 * a leitura legada em base64 também não enviou (0.29.2). Agora quem
 * lê do disco é a rede nativa do React Native: FormData com o
 * objeto { uri, name, type } enviado por XHR PUT para a URL
 * assinada de upload. A URL assinada nasce pelo cliente Supabase
 * logado, então as policies do bucket continuam valendo (insert só
 * de participante, caminho <conversa>/<uid>/arquivo); nenhuma chave
 * secreta entra. Erros carregam a etapa ("preparar arquivo" /
 * "subir arquivo") para o toast não ser genérico.
 */
export async function uploadChatFile(
  conversationId: string,
  senderId: string,
  uri: string,
  name: string,
  mimeType: string,
  knownSize = 0,
  onProgress?: (percent: number) => void,
): Promise<{ path: string; size: number }> {
  const client = requireSupabase();
  // file_size: tamanho do seletor; se ele não informar, só o
  // metadado via getInfoAsync legado (sem ler o conteúdo).
  let size = knownSize;
  if (!size || size <= 0) {
    try {
      const FileSystem = await import("expo-file-system/legacy");
      const info = await FileSystem.getInfoAsync(uri);
      size = info.exists && !info.isDirectory ? info.size : 0;
    } catch (e) {
      throw new Error(
        `preparar arquivo: não deu para confirmar o tamanho (${e instanceof Error ? e.message : "erro desconhecido"})`,
      );
    }
  }
  if (!size || size <= 0) {
    throw new Error(
      "preparar arquivo: o tamanho do arquivo não foi informado pelo aparelho",
    );
  }
  if (size > CHAT_FILE_MAX_BYTES) {
    throw new Error("preparar arquivo: o arquivo passa do limite de 10 MB do chat");
  }
  const path = `${conversationId}/${senderId}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}.${chatFileExtension(name)}`;
  const { data, error } = await client.storage
    .from(CHAT_FILES_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data?.signedUrl) {
    throw new Error(
      `subir arquivo: não deu para autorizar o upload (${error?.message ?? "sem URL assinada"})`,
    );
  }
  await putFileFormData(data.signedUrl, uri, name, mimeType, "subir arquivo", onProgress);
  return { path, size };
}

/** PUT multipart nativo: o React Native lê o uri do disco. */
function putFileFormData(
  signedUrl: string,
  uri: string,
  name: string,
  mimeType: string,
  stage = "subir arquivo",
  onProgress?: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("cacheControl", "3600");
    // Objeto de arquivo do React Native: não é Blob da web; a rede
    // nativa abre o uri e monta a parte multipart com nome e tipo.
    form.append("file", {
      uri,
      name,
      type: mimeType,
    } as unknown as Blob);
    const request = new XMLHttpRequest();
    request.open("PUT", signedUrl, true);
    request.setRequestHeader("x-upsert", "false");
    if (onProgress && request.upload) {
      request.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(
            Math.min(100, Math.round((event.loaded / event.total) * 100)),
          );
        }
      };
    }
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
        return;
      }
      const body = (request.responseText ?? "").slice(0, 160);
      reject(
        new Error(
          `${stage}: o servidor recusou o upload (HTTP ${request.status}${body ? ` — ${body}` : ""})`,
        ),
      );
    };
    request.onerror = () =>
      reject(
        new Error(
          `${stage}: falha de rede ao enviar do aparelho`,
        ),
      );
    request.ontimeout = () =>
      reject(new Error(`${stage}: o upload demorou demais e expirou`));
    request.send(form);
  });
}

export async function removeChatFile(path: string): Promise<void> {
  if (!supabase) return;
  await supabase.storage.from(CHAT_FILES_BUCKET).remove([path]);
}

const fileUrlCache = new Map<string, { url: string; expiresAt: number }>();
const fileUrlPending = new Map<string, Promise<string | null>>();

/** URL assinada curta (10 min) para baixar/abrir, com cache (1.16.0). */
export async function signedChatFileUrl(
  path: string,
): Promise<string | null> {
  const cached = fileUrlCache.get(path);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.url;
  const inFlight = fileUrlPending.get(path);
  if (inFlight) return inFlight;
  if (!supabase) return null;
  const client = supabase;
  const request = (async () => {
    const { data, error } = await client.storage
      .from(CHAT_FILES_BUCKET)
      .createSignedUrl(path, 600);
    if (error || !data?.signedUrl) return null;
    fileUrlCache.set(path, {
      url: data.signedUrl,
      expiresAt: Date.now() + 600_000,
    });
    return data.signedUrl;
  })();
  fileUrlPending.set(path, request);
  try {
    return await request;
  } finally {
    fileUrlPending.delete(path);
  }
}

/**
 * Minha próxima reserva confirmada, para o card de confirmação da
 * ação do botão + (0.15.0). null se não houver. Só profissional,
 * sala, modalidade e horário — nenhum dado de paciente.
 */
export async function fetchMyNextBooking(
  userId: string,
): Promise<ChatBookingCard | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("bookings")
    .select(
      "id, starts_at, ends_at, room:rooms(name), " +
        "roomType:room_types(name), " +
        "professional:profiles!bookings_professional_id_fkey(display_name)",
    )
    .eq("professional_id", userId)
    .eq("status", "confirmada")
    .gt("ends_at", new Date().toISOString())
    .order("starts_at")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as {
    id: string;
    starts_at: string;
    ends_at: string;
    room: { name: string } | null;
    roomType: { name: string } | null;
    professional: { display_name: string } | null;
  };
  return {
    bookingId: row.id,
    professionalName: row.professional?.display_name ?? "Profissional",
    roomName: row.room?.name ?? "Sala",
    roomTypeName: row.roomType?.name ?? null,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
  };
}

/**
 * Envia o card da reserva pela RPC: o banco revalida que a reserva
 * é da remetente, confirmada e futura, e monta o payload — o app
 * manda só os ids, então ninguém forja card alheio.
 */
export async function sendChatBookingCard(
  conversationId: string,
  bookingId: string,
  replyToId?: string | null,
): Promise<ChatMessageDetailed> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("send_chat_booking_card", {
    p_conversation_id: conversationId,
    p_booking_id: bookingId,
    p_reply_to_id: replyToId ?? null,
  });
  if (error) throw error;
  const sent = await fetchChatMessage(data as string);
  if (!sent) throw new Error("O card foi enviado, mas não voltou do banco.");
  return sent;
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
 * Limpar conversa só para mim (0.30.0): grava o marco cleared_at na
 * minha linha de participante pela RPC (horário do servidor). As
 * mensagens continuam no banco e para os outros; para mim, só as
 * posteriores ao marco aparecem — em qualquer aparelho.
 */
export async function clearChatConversation(
  conversationId: string,
): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("clear_chat_conversation", {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
  return data as string;
}

/** Meu marco de limpeza numa conversa (null = nunca limpei / migration pendente). */
export async function fetchMyChatClearedAt(
  conversationId: string,
  myId: string,
): Promise<string | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("chat_participants")
    .select("cleared_at")
    .eq("conversation_id", conversationId)
    .eq("user_id", myId)
    .maybeSingle();
  if (error) {
    if (isChatMigrationMissing(error)) return null;
    throw error;
  }
  return (data as { cleared_at: string | null } | null)?.cleared_at ?? null;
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

/**
 * Lista de conversas estilo WhatsApp (0.24.0), sem migration nova:
 * tudo sai das tabelas que já existem (chat_conversations,
 * chat_participants.last_read_at e chat_messages). São poucas
 * consultas em paralelo — minhas participações, as conversas, os
 * participantes delas e, por conversa, a última mensagem (limit 1)
 * + a contagem de não lidas (head count). Com ~7 pessoas na clínica
 * isso é barato; se a equipe crescer muito, o caminho é uma RPC de
 * resumo no banco, não mais consultas no app.
 */

/** Última mensagem de uma conversa, para a prévia da lista. */
export interface ChatLastMessage {
  id: string;
  sender_id: string;
  senderName: string;
  senderRole: Profile["role"];
  /** Caminho da foto (profiles.avatar_path); null/ausente = sem foto. */
  senderAvatarPath?: string | null;
  kind: ChatMessage["kind"];
  body: string | null;
  deleted_at: string | null;
  attachment_path: string | null;
  file_name: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

/** Resumo de uma conversa existente minha, para a lista do chat. */
export interface ChatConversationSummary {
  conversationId: string;
  kind: "equipe" | "direta";
  /** A outra pessoa nas diretas; null na equipe. */
  otherPersonId: string | null;
  lastMessage: ChatLastMessage | null;
  unreadCount: number;
  /** Marco do meu "limpar conversa" (0.30.0); null = nunca limpei. */
  clearedAt: string | null;
  /** userId -> last_read_at de todos os participantes (para os ticks). */
  participantsReadAt: Record<string, string | null>;
}

interface MyParticipation {
  conversation_id: string;
  last_read_at: string | null;
  cleared_at: string | null;
}

async function fetchMyParticipations(
  myId: string,
): Promise<MyParticipation[]> {
  const client = requireSupabase();
  const withCleared = await client
    .from("chat_participants")
    .select("conversation_id, last_read_at, cleared_at")
    .eq("user_id", myId);
  if (!withCleared.error) {
    return (withCleared.data as MyParticipation[] | null) ?? [];
  }
  // Migration do limpar conversa ainda não rodada: a lista abre sem
  // o marco em vez de quebrar; limpar avisa o caminho pelo erro.
  if (!isChatMigrationMissing(withCleared.error)) throw withCleared.error;
  const { data, error } = await client
    .from("chat_participants")
    .select("conversation_id, last_read_at")
    .eq("user_id", myId);
  if (error) throw error;
  return ((data as Omit<MyParticipation, "cleared_at">[] | null) ?? []).map(
    (row) => ({ ...row, cleared_at: null }),
  );
}

/**
 * Não lidas de uma conversa: mensagens dos outros, não apagadas,
 * depois do meu last_read_at. Sem last_read_at (nunca abri), contam
 * todas as dos outros. Head count: nenhuma linha volta, só o total.
 */
async function countUnreadInConversation(
  conversationId: string,
  myId: string,
  myLastReadAt: string | null,
  myClearedAt: string | null = null,
): Promise<number> {
  const client = requireSupabase();
  let query = client
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("conversation_id", conversationId)
    .neq("sender_id", myId)
    .is("deleted_at", null);
  // Não lida é depois da leitura E depois do marco de limpeza.
  const threshold =
    myLastReadAt && myClearedAt
      ? myLastReadAt > myClearedAt
        ? myLastReadAt
        : myClearedAt
      : (myLastReadAt ?? myClearedAt);
  if (threshold) query = query.gt("created_at", threshold);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

/**
 * Resumo da lista numa consulta só (1.16.0, migration
 * 20261217160000_chat_resumo_lista): a RPC
 * chat_conversation_summaries devolve, por conversa minha, última
 * mensagem, não lidas, marco de limpeza e last_read_at de todas —
 * antes eram 2 consultas por conversa (última + não lidas) além das
 * de participações/conversas/participantes, recarregadas a cada
 * mensagem que chegava. Sem a migration rodada, cai para o caminho
 * antigo (fetchChatConversationListFallback) sem quebrar a lista; o
 * aviso de migration pendente fica no relatório da entrega.
 */
let summariesRpcUnavailable = false;

interface SummaryRpcRow {
  conversation_id: string;
  kind: "equipe" | "direta";
  other_person_id: string | null;
  cleared_at: string | null;
  unread_count: number | string;
  participants_read_at: Record<string, string | null> | null;
  last_message: {
    id: string;
    sender_id: string;
    sender_name: string | null;
    sender_role: Profile["role"] | null;
    sender_avatar_path?: string | null;
    kind: ChatMessage["kind"];
    body: string | null;
    deleted_at: string | null;
    attachment_path: string | null;
    file_name: string | null;
    payload: Record<string, unknown> | null;
    created_at: string;
  } | null;
}

function isMissingRpc(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  const message = String((error as { message?: unknown }).message ?? "");
  return (
    code === "PGRST202" ||
    code === "42883" ||
    // 42703: função instalada com coluna que não existe (ex.: c.tipo
    // em vez de c.kind) — trata como migration pendente e usa o
    // caminho antigo em vez de quebrar a lista.
    code === "42703" ||
    message.includes("chat_conversation_summaries")
  );
}

async function fetchChatConversationListRpc(): Promise<
  ChatConversationSummary[] | null
> {
  if (summariesRpcUnavailable) return null;
  const client = requireSupabase();
  const { data, error } = await client.rpc("chat_conversation_summaries");
  if (error) {
    if (isMissingRpc(error)) {
      // Migration ainda não rodada: não tenta de novo nesta sessão.
      summariesRpcUnavailable = true;
      return null;
    }
    throw error;
  }
  return ((data as SummaryRpcRow[] | null) ?? []).map((row) => ({
    conversationId: row.conversation_id,
    kind: row.kind,
    otherPersonId: row.other_person_id,
    lastMessage: row.last_message
      ? {
          id: row.last_message.id,
          sender_id: row.last_message.sender_id,
          senderName: row.last_message.sender_name ?? "Profissional",
          senderRole: row.last_message.sender_role ?? "profissional",
          senderAvatarPath: row.last_message.sender_avatar_path ?? null,
          kind: row.last_message.kind,
          body: row.last_message.body,
          deleted_at: row.last_message.deleted_at ?? null,
          attachment_path: row.last_message.attachment_path ?? null,
          file_name: row.last_message.file_name ?? null,
          payload: row.last_message.payload ?? {},
          created_at: row.last_message.created_at,
        }
      : null,
    unreadCount: Number(row.unread_count) || 0,
    clearedAt: row.cleared_at ?? null,
    participantsReadAt: row.participants_read_at ?? {},
  }));
}

export async function fetchChatConversationList(
  myId: string,
): Promise<ChatConversationSummary[]> {
  const viaRpc = await fetchChatConversationListRpc();
  if (viaRpc) return viaRpc;
  return fetchChatConversationListFallback(myId);
}

async function fetchChatConversationListFallback(
  myId: string,
): Promise<ChatConversationSummary[]> {
  const client = requireSupabase();
  const mine = await fetchMyParticipations(myId);
  if (mine.length === 0) return [];
  const conversationIds = mine.map((p) => p.conversation_id);
  const myReadAt = new Map(mine.map((p) => [p.conversation_id, p.last_read_at]));
  const myClearedAt = new Map(
    mine.map((p) => [p.conversation_id, p.cleared_at]),
  );

  const [conversationsResult, participantsResult] = await Promise.all([
    client
      .from("chat_conversations")
      .select("id, kind")
      .in("id", conversationIds),
    client
      .from("chat_participants")
      .select("conversation_id, user_id, last_read_at")
      .in("conversation_id", conversationIds),
  ]);
  if (conversationsResult.error) throw conversationsResult.error;
  if (participantsResult.error) throw participantsResult.error;

  const participantsByConversation = new Map<
    string,
    Record<string, string | null>
  >();
  for (const row of (participantsResult.data as
    | { conversation_id: string; user_id: string; last_read_at: string | null }[]
    | null) ?? []) {
    const map = participantsByConversation.get(row.conversation_id) ?? {};
    map[row.user_id] = row.last_read_at;
    participantsByConversation.set(row.conversation_id, map);
  }

  const conversations =
    (conversationsResult.data as
      | { id: string; kind: "equipe" | "direta" }[]
      | null) ?? [];

  return Promise.all(
    conversations.map(async (conversation) => {
      const clearedAt = myClearedAt.get(conversation.id) ?? null;
      let lastQuery = client
        .from("chat_messages")
        .select(
          "id, sender_id, kind, body, deleted_at, attachment_path, file_name, payload, created_at, " +
            "sender:profiles!chat_messages_sender_id_fkey(display_name, role)",
        )
        .eq("conversation_id", conversation.id);
      // Prévia respeita o limpar conversa: última mensagem anterior
      // ao marco não aparece para mim.
      if (clearedAt) lastQuery = lastQuery.gt("created_at", clearedAt);
      const [lastResult, unreadCount] = await Promise.all([
        lastQuery
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(1)
          .maybeSingle(),
        countUnreadInConversation(
          conversation.id,
          myId,
          myReadAt.get(conversation.id) ?? null,
          clearedAt,
        ),
      ]);
      if (lastResult.error) throw lastResult.error;
      const lastRow = lastResult.data as
        | (Omit<ChatLastMessage, "senderName"> & {
            sender: { display_name: string; role: Profile["role"] } | null;
          })
        | null;
      const participantsReadAt =
        participantsByConversation.get(conversation.id) ?? {};
      const otherPersonId =
        conversation.kind === "direta"
          ? (Object.keys(participantsReadAt).find((id) => id !== myId) ??
            null)
          : null;
      return {
        conversationId: conversation.id,
        kind: conversation.kind,
        otherPersonId,
        lastMessage: lastRow
          ? {
              id: lastRow.id,
              sender_id: lastRow.sender_id,
              senderName: lastRow.sender?.display_name ?? "Profissional",
              senderRole: lastRow.sender?.role ?? "profissional",
              kind: lastRow.kind,
              body: lastRow.body,
              deleted_at: lastRow.deleted_at ?? null,
              attachment_path: lastRow.attachment_path ?? null,
              file_name: lastRow.file_name ?? null,
              payload: lastRow.payload ?? {},
              created_at: lastRow.created_at,
            }
          : null,
        unreadCount,
        clearedAt,
        participantsReadAt,
      };
    }),
  );
}

/**
 * Total de mensagens não lidas em todas as minhas conversas, para o
 * selo da dock. Mesma lógica da lista, sem trazer prévias.
 */
export async function countUnreadChatMessages(
  myId: string,
): Promise<number> {
  // Mesmo caminho da lista: uma consulta só quando a RPC existe.
  const viaRpc = await fetchChatConversationListRpc().catch(() => null);
  if (viaRpc) {
    return viaRpc.reduce((total, summary) => total + summary.unreadCount, 0);
  }
  const mine = await fetchMyParticipations(myId);
  const counts = await Promise.all(
    mine.map((p) =>
      countUnreadInConversation(
        p.conversation_id,
        myId,
        p.last_read_at,
        p.cleared_at,
      ),
    ),
  );
  return counts.reduce((total, count) => total + count, 0);
}

/** last_read_at de todos os participantes de uma conversa (ticks). */
export async function fetchChatParticipantsReadAt(
  conversationId: string,
): Promise<Record<string, string | null>> {
  const client = requireSupabase();
  const { data, error } = await client
    .from("chat_participants")
    .select("user_id, last_read_at")
    .eq("conversation_id", conversationId);
  if (error) throw error;
  const map: Record<string, string | null> = {};
  for (const row of (data as
    | { user_id: string; last_read_at: string | null }[]
    | null) ?? []) {
    map[row.user_id] = row.last_read_at;
  }
  return map;
}

/**
 * true quando TODOS os outros participantes já leram até `createdAt`
 * (tick azul). Sem nenhum outro participante, false: ninguém leu.
 */
export function isReadByAllOthers(
  participantsReadAt: Record<string, string | null>,
  myId: string,
  createdAt: string,
): boolean {
  const others = Object.entries(participantsReadAt).filter(
    ([userId]) => userId !== myId,
  );
  if (others.length === 0) return false;
  const created = new Date(createdAt).getTime();
  return others.every(
    ([, readAt]) => readAt !== null && new Date(readAt).getTime() >= created,
  );
}

/**
 * Assina o que muda a lista de conversas: mensagens novas/alteradas
 * (a RLS só entrega as das minhas conversas) e o meu próprio
 * last_read_at. Quem chama recarrega os resumos com debounce.
 *
 * O UPDATE de chat_participants chega ao vivo depois da migration
 * 20261214214500 (chat_participants na publicação supabase_realtime;
 * a policy de SELECT já deixava participantes da mesma conversa
 * enxergarem o last_read_at uns dos outros). Antes dela ser rodada,
 * a lista continua recarregando ao voltar da conversa e o selo ao
 * focar — a assinatura fica pronta e inofensiva.
 */
export function subscribeChatList(
  myId: string,
  onChange: () => void,
): () => void {
  const client = requireSupabase();
  subscriptionSeq += 1;
  const channel = client
    .channel(`chat-lista-${subscriptionSeq}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "chat_messages" },
      () => onChange(),
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "chat_messages" },
      () => onChange(),
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "chat_participants",
        filter: `user_id=eq.${myId}`,
      },
      () => onChange(),
    )
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}

/**
 * Assina o last_read_at dos participantes da conversa aberta, para o
 * tick azul chegar sem reabrir. Depende da migration 20261214214500
 * (chat_participants na publicação supabase_realtime); quem chama
 * mantém uma reconsulta espaçada como rede de segurança para socket
 * caído/migration ainda não rodada.
 */
export function subscribeChatParticipantsRead(
  conversationId: string,
  onChange: (userId: string, lastReadAt: string | null) => void,
): () => void {
  const client = requireSupabase();
  subscriptionSeq += 1;
  const channel = client
    .channel(`chat-leitura-${conversationId}-${subscriptionSeq}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "chat_participants",
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        const row = payload.new as {
          user_id?: string;
          last_read_at?: string | null;
        };
        if (row.user_id) onChange(row.user_id, row.last_read_at ?? null);
      },
    )
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}

/**
 * "Digitando" (0.25.0): Broadcast do Realtime por conversa, sem
 * gravar nada no banco. Quem digita emite o sinal com throttle
 * (~2 s) e quem recebe expira em ~4 s; o payload é só userId, nome e
 * o booleano — nenhum conteúdo de mensagem passa por aqui.
 *
 * Canal público com nome derivado do conversationId (UUID): quem não
 * conhece o UUID da conversa não encontra o canal, mas ele NÃO é um
 * canal privado com autorização Realtime (isso pediria policies em
 * realtime.messages amarradas à participação). O risco real aceito:
 * alguém com o UUID e a chave publishable poderia ouvir/forjar um
 * "digitando" com nome qualquer — sem acesso a mensagens, que
 * continuam atrás da RLS. Se um dia isso incomodar, o caminho é
 * canal privado + policy, sem mudar o payload.
 */
export interface ChatTypingSignal {
  userId: string;
  name: string;
  typing: boolean;
}

export interface ChatTypingChannel {
  send: (signal: ChatTypingSignal) => void;
  close: () => void;
}

export function createChatTypingChannel(
  conversationId: string,
  onSignal: (signal: ChatTypingSignal) => void,
): ChatTypingChannel {
  const client = requireSupabase();
  const channel = client.channel(`chat-typing-${conversationId}`, {
    config: { broadcast: { self: false, ack: false } },
  });
  channel
    .on("broadcast", { event: "typing" }, ({ payload }) => {
      const data = payload as Partial<ChatTypingSignal> | null;
      if (
        !data ||
        typeof data.userId !== "string" ||
        typeof data.name !== "string" ||
        typeof data.typing !== "boolean"
      ) {
        return;
      }
      onSignal({
        userId: data.userId,
        name: data.name.slice(0, 80),
        typing: data.typing,
      });
    })
    .subscribe();
  return {
    send: (signal) => {
      void channel
        .send({ type: "broadcast", event: "typing", payload: signal })
        .catch(() => {
          // Digitando é enfeite: falhar em silêncio, nunca travar o envio.
        });
    },
    close: () => {
      void client.removeChannel(channel);
    },
  };
}
