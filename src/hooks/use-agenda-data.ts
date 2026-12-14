import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  fetchAgendaData,
  traduzErroDados,
  type AgendaData,
} from "../lib/agenda-data";
import { supabase } from "../lib/supabase";

/**
 * Dados da agenda para um intervalo, com:
 * - cache simples em memória por intervalo (trocar de semana e voltar
 *   não refaz a consulta; Realtime/pull-to-refresh invalidam);
 * - assinatura Realtime em bookings, room_blocks e rooms: qualquer
 *   mudança recarrega sem fechar o app;
 * - reconexão: se o canal cair e voltar (SUBSCRIBED de novo), recarrega
 *   para não ficar com dado velho; voltar ao primeiro plano também recarrega;
 * - cleanup do canal ao desmontar.
 */

const cache = new Map<string, AgendaData>();

/**
 * Invalida o cache da agenda depois de uma mutação (criar/editar/cancelar).
 * As telas recarregam ao voltar ao foco (ver useFocusEffect abaixo) e o
 * Realtime cobre quem já está olhando para a agenda.
 */
export function invalidateAgendaCache() {
  cache.clear();
}

export interface UseAgendaData {
  data: AgendaData | null;
  /** Primeira carga (sem dado em cache para mostrar). */
  loading: boolean;
  /** Pull-to-refresh em andamento. */
  refreshing: boolean;
  /** Erro traduzido (pt-BR) da última tentativa, se não há dado para mostrar. */
  error: string | null;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
}

export function useAgendaData(start: Date, end: Date): UseAgendaData {
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const cacheKey = `${startIso}|${endIso}`;
  const channelSuffix = useId().replace(/[^a-zA-Z0-9]/g, "");

  const [data, setData] = useState<AgendaData | null>(
    () => cache.get(cacheKey) ?? null,
  );
  const [loading, setLoading] = useState(() => !cache.has(cacheKey));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh" | "silent") => {
      const seq = ++loadSeqRef.current;
      if (mode === "refresh") setRefreshing(true);
      if (mode === "initial") setLoading(true);
      try {
        const fresh = await fetchAgendaData(
          new Date(startIso),
          new Date(endIso),
        );
        cache.set(cacheKey, fresh);
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        setData(fresh);
        setError(null);
      } catch (err) {
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        // Com dado já na tela, mantém o dado; sem dado, mostra o erro.
        setError((current) =>
          cache.has(cacheKey) ? current : traduzErroDados(err),
        );
      } finally {
        if (mountedRef.current && seq === loadSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [cacheKey, startIso, endIso],
  );

  const scheduleSilentReload = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      invalidateAgendaCache();
      void load("silent");
    }, 300);
  }, [load]);

  // Carga inicial / troca de intervalo: usa o cache se existir.
  useEffect(() => {
    mountedRef.current = true;
    const cached = cache.get(cacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
      setError(null);
    } else {
      setData(null);
      void load("initial");
    }
    return () => {
      mountedRef.current = false;
    };
  }, [cacheKey, load]);

  // Voltou ao foco com o cache invalidado (ex.: criou uma reserva na tela
  // de nova reserva e voltou): recarrega em silêncio, sem piscar skeleton.
  useFocusEffect(
    useCallback(() => {
      if (!cache.has(cacheKey)) void load("silent");
    }, [cacheKey, load]),
  );

  // Realtime + volta ao primeiro plano.
  useEffect(() => {
    if (!supabase) return;
    let hadDisconnect = false;
    const channel = supabase
      .channel(`agenda-${channelSuffix}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bookings" },
        scheduleSilentReload,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "room_blocks" },
        scheduleSilentReload,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms" },
        scheduleSilentReload,
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          // Reconectou depois de uma queda: pode ter perdido eventos.
          if (hadDisconnect) {
            hadDisconnect = false;
            scheduleSilentReload();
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
      if (state === "active") scheduleSilentReload();
    });

    return () => {
      appStateSub.remove();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      void supabase?.removeChannel(channel);
    };
  }, [channelSuffix, scheduleSilentReload]);

  const refresh = useCallback(async () => {
    invalidateAgendaCache();
    await load("refresh");
  }, [load]);

  const retry = useCallback(async () => {
    setError(null);
    await load("initial");
  }, [load]);

  return { data, loading, refreshing, error, refresh, retry };
}
