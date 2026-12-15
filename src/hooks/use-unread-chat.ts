import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { useAuth } from "../lib/auth";
import { countUnreadChatMessages, subscribeChatList } from "../lib/chat";

/**
 * Contagem de mensagens do chat não lidas de quem está logado, para
 * o selo do módulo Chat na dock (0.24.0). Mesmo modelo do
 * use-unread-notifications: realtime (mensagens das minhas conversas,
 * filtradas pela RLS), refetch ao focar e ao voltar ao primeiro
 * plano, debounce e erro mantendo o último valor. Sem sessão/perfil: 0.
 *
 * O segundo refetch atrasado cobre a leitura feita dentro da conversa
 * aberta: o markChatRead é assíncrono e o UPDATE de chat_participants
 * ainda não está na publicação realtime, então sem ele o selo poderia
 * ficar aceso até o próximo foco.
 */
export function useUnreadChat(): number {
  const { session, profile } = useAuth();
  const userId = session && profile ? profile.id : null;
  const [count, setCount] = useState(0);

  const mountedRef = useRef(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lateRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    if (!userId) {
      if (mountedRef.current) setCount(0);
      return;
    }
    try {
      const fresh = await countUnreadChatMessages(userId);
      if (mountedRef.current) setCount(fresh);
    } catch {
      // Selo é acessório: sem conexão, mantém a última contagem conhecida.
    }
  }, [userId]);

  const scheduleReload = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void load();
    }, 400);
    if (lateRef.current) clearTimeout(lateRef.current);
    lateRef.current = setTimeout(() => {
      void load();
    }, 3000);
  }, [load]);

  useEffect(() => {
    mountedRef.current = true;
    void load();
    return () => {
      mountedRef.current = false;
    };
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    if (!userId) return;
    let unsubscribe: (() => void) | null = null;
    try {
      unsubscribe = subscribeChatList(userId, scheduleReload);
    } catch {
      // Sem Supabase configurado o selo só fica em 0; a tela do chat
      // é quem mostra o caminho de configuração.
    }
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") scheduleReload();
    });
    return () => {
      appStateSub.remove();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (lateRef.current) clearTimeout(lateRef.current);
      unsubscribe?.();
    };
  }, [scheduleReload, userId]);

  return userId ? count : 0;
}
