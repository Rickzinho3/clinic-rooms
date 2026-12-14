/**
 * Configuração do app "Entre Salas".
 *
 * A URL e a chave publishable do Supabase são valores PÚBLICOS de cliente:
 * elas identificam o projeto e toda a proteção real está nas políticas de
 * Row Level Security (RLS) do banco. Por isso existe um fallback no código,
 * para o app rodar no Expo Go logo após clonar, sem passo manual.
 *
 * A chave secreta (service_role / secret key) NUNCA entra no app, no repo
 * ou no chat — ela ignora o RLS.
 *
 * Se EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY estiverem
 * definidas no .env, elas têm prioridade sobre o fallback.
 */
const FALLBACK_SUPABASE_URL = "https://vmucpzevspztfbajfctl.supabase.co";
const FALLBACK_SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_Cqbyt1ddJI8k0XPBWuVaAw_1B8IGJiE";

export const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || FALLBACK_SUPABASE_URL;

export const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
  FALLBACK_SUPABASE_PUBLISHABLE_KEY;

/** true quando dá para criar o cliente Supabase. */
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/** Fuso oficial da clínica. Toda exibição de horário usa este fuso. */
export const CLINIC_TIME_ZONE = "America/Sao_Paulo";

/** Duração padrão de uma sessão, em minutos (ajustável por reserva). */
export const DEFAULT_SESSION_MINUTES = 50;

export const APP_NAME = "Entre Salas";
export const APP_TAGLINE = "A agenda das salas, sem conflito.";
export const APP_VERSION = "0.20.1";

