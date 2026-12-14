import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AppState } from "react-native";

import { useAuth } from "../lib/auth";
import { countUnreadNotifications } from "../lib/exchanges";
import { supabase } from "../lib/supabase";

/**
 * Contagem de avisos não lidos de quem está logado, para o selo da aba
 * Trocas. Realtime em notifications filtrado pelo próprio usuário,
 * refetch ao focar e ao voltar ao primeiro plano. Sem sessão/perfil: 0.
 * Erro de contagem nunca quebra a navegação — mantém o último valor.
 */
export function useUnreadNotifications(): number {
  const { session, profile } = useAuth();
  const userId = session && profile ? profile.id : null;
  const channelSuffix = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [count, setCount] = useState(0);

  const mountedRef = useRef(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    if (!userId) {
      if (mountedRef.current) setCount(0);
      return;
    }
    try {
      const fresh = await countUnreadNotifications(userId);
      if (mountedRef.current) setCount(fresh);
    } catch {
      // Selo é acessório: sem conexão, mantém a última contagem conhecida.
    }
  }, [userId]);

  const scheduleReload = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void load();
    }, 300);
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
    if (!supabase || !userId) return;
    let hadDisconnect = false;
    const channel = supabase
      .channel(`avisos-${channelSuffix}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        scheduleReload,
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (hadDisconnect) {
            hadDisconnect = false;
            scheduleReload();
          }
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          hadDisconnect = true;
        }
      });

    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") scheduleReload();
    });

    return () => {
      appStateSub.remove();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      void supabase?.removeChannel(channel);
    };
  }, [channelSuffix, scheduleReload, userId]);

  return userId ? count : 0;
}
