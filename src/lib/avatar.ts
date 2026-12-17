import { supabase } from "./supabase";

/**
 * Fotos de perfil (0.12.0): bucket privado `avatars` no Supabase Storage.
 * O banco guarda só o caminho (`profiles.avatar_path`); a exibição usa
 * URL assinada de curta duração, gerada aqui e cacheada por caminho.
 * Sem a migration da foto rodada, tudo degrada para as iniciais — nada
 * quebra (a consulta de caminhos falha em silêncio e volta vazia).
 */

export const AVATARS_BUCKET = "avatars";

let avatarPathsCache: {
  map: Map<string, string | null>;
  expiresAt: number;
} | null = null;
let avatarPathsPending: Promise<Map<string, string | null>> | null = null;

/**
 * Mapa id da profissional -> caminho da foto (ou null), com cache de
 * 60 s e uma consulta só por vez (1.16.0): abrir conversa, lista e
 * perfil pediam o mapa inteiro em sequência a cada vez. Foto trocada
 * aparece em até 1 min — a tela de perfil busca a pessoa de novo.
 */
export async function fetchAvatarPaths(): Promise<
  Map<string, string | null>
> {
  if (avatarPathsCache && avatarPathsCache.expiresAt > Date.now()) {
    return avatarPathsCache.map;
  }
  if (avatarPathsPending) return avatarPathsPending;
  const request = (async () => {
    const map = new Map<string, string | null>();
    if (!supabase) return map;
    const { data, error } = await supabase
      .from("profiles")
      .select("id, avatar_path");
    if (error || !data) return map;
    for (const row of data as { id: string; avatar_path: string | null }[]) {
      map.set(row.id, row.avatar_path ?? null);
    }
    avatarPathsCache = { map, expiresAt: Date.now() + 60_000 };
    return map;
  })();
  avatarPathsPending = request;
  try {
    return await request;
  } finally {
    avatarPathsPending = null;
  }
}

const signedCache = new Map<string, { url: string; expiresAt: number }>();
const pending = new Map<string, Promise<string | null>>();

/** URL assinada (1 h) da foto, com cache; null se não der para assinar. */
export async function signedAvatarUrl(
  path: string,
): Promise<string | null> {
  const cached = signedCache.get(path);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.url;
  const inFlight = pending.get(path);
  if (inFlight) return inFlight;
  if (!supabase) return null;
  const client = supabase;
  const request = (async () => {
    const { data, error } = await client.storage
      .from(AVATARS_BUCKET)
      .createSignedUrl(path, 3600);
    if (error || !data?.signedUrl) return null;
    signedCache.set(path, {
      url: data.signedUrl,
      expiresAt: Date.now() + 3600_000,
    });
    return data.signedUrl;
  })();
  pending.set(path, request);
  try {
    return await request;
  } finally {
    pending.delete(path);
  }
}

/** Iniciais para o fallback sem foto (primeira + última letra). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
}
