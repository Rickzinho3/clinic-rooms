import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { clearChatCache } from "./chat-cache";
import { unregisterPushToken } from "./push-notifications";
import { supabase } from "./supabase";
import type { Profile } from "./types";

interface AuthState {
  /** true enquanto a sessão inicial está sendo restaurada. */
  loading: boolean;
  session: Session | null;
  /** Perfil da tabela `profiles`; null se a migration ainda não foi aplicada. */
  profile: Profile | null;
  profileError: string | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string | null>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(Boolean(supabase));
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfile = useCallback(async (userId: string | undefined) => {
    if (!supabase || !userId) {
      setProfile(null);
      setProfileError(null);
      return;
    }
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (error) {
      // Ex.: migration ainda não aplicada no projeto Supabase.
      setProfile(null);
      setProfileError(error.message);
      return;
    }
    setProfile((data as Profile | null) ?? null);
    setProfileError(data ? null : "Perfil ainda não criado no banco.");
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;
    // Rede de segurança: se a restauração da sessão travar (rede, storage),
    // o gate libera para a tela de login em vez de ficar carregando para
    // sempre. Se a sessão chegar depois, o onAuthStateChange corrige a rota.
    const timeout = setTimeout(() => {
      if (mounted) setLoading(false);
    }, 8000);
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        // Libera a tela já com a sessão; o perfil carrega em segundo plano
        // (antes, uma consulta de perfil lenta travava o app no loading).
        setLoading(false);
        void loadProfile(data.session?.user.id);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    let previousUserId: string | null = null;
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        // Troca de conta/sessão encerrada: o cache local do chat da
        // conta anterior sai do aparelho (0.27.0).
        const nextUserId = nextSession?.user.id ?? null;
        if (previousUserId && previousUserId !== nextUserId) {
          void clearChatCache(previousUserId);
        }
        previousUserId = nextUserId;
        setSession(nextSession);
        setLoading(false);
        void loadProfile(nextSession?.user.id);
      },
    );
    return () => {
      mounted = false;
      clearTimeout(timeout);
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const value = useMemo<AuthState>(
    () => ({
      loading,
      session,
      profile,
      profileError,
      signIn: async (email, password) => {
        if (!supabase) return "Supabase não configurado.";
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        return error ? traduzErroAuth(error.message) : null;
      },
      signOut: async () => {
        const userId = session?.user.id;
        // Antes de encerrar a sessão: o aparelho para de receber
        // push da conta que está saindo (1.3.0).
        if (userId) await unregisterPushToken(userId);
        await supabase?.auth.signOut();
        // Mensagens locais são da conta que saiu: limpa junto.
        if (userId) await clearChatCache(userId);
        setProfile(null);
      },
      requestPasswordReset: async (email) => {
        if (!supabase) return "Supabase não configurado.";
        const { error } = await supabase.auth.resetPasswordForEmail(
          email.trim().toLowerCase(),
        );
        return error ? traduzErroAuth(error.message) : null;
      },
      refreshProfile: () => loadProfile(session?.user.id),
    }),
    [loading, session, profile, profileError, loadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth precisa estar dentro de <AuthProvider>.");
  return ctx;
}

function traduzErroAuth(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials"))
    return "E-mail ou senha incorretos.";
  if (m.includes("email not confirmed"))
    return "E-mail ainda não confirmado. Verifique sua caixa de entrada.";
  if (m.includes("rate limit") || m.includes("too many"))
    return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  return message;
}
