import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  fetchExchanges,
  fetchNotifications,
  traduzErroTroca,
  type ExchangeDetailed,
} from "../lib/exchanges";
import { supabase } from "../lib/supabase";
import type { AppNotification, RoomTypeCompatibility } from "../lib/types";

/**
 * Dados da aba Trocas: pedidos visíveis, avisos e compatibilidades.
 * Espelha o padrão de use-agenda-data: Realtime em room_exchanges,
 * notifications e bookings (reserva cancelada/editada muda o estado do
 * pedido) com debounce, refetch ao focar e ao voltar ao primeiro plano,
 * reconexão recarrega, cleanup ao desmontar. Sem cache: a lista é leve
 * e precisa refletir decisões na hora.
 */

export interface ExchangesScreenData {
  exchanges: ExchangeDetailed[];
  notifications: AppNotification[];
  compatibility: RoomTypeCompatibility[];
  compatSet: Set<string>;
}

export interface UseExchangesData {
  data: ExchangesScreenData | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
  /** Recarrega em silêncio (depois de aceitar/recusar/marcar lida). */
  reload: () => Promise<void>;
}

export function useExchangesData(): UseExchangesData {
  const channelSuffix = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [data, setData] = useState<ExchangesScreenData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const hasDataRef = useRef(false);
  const loadSeqRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (mode: "initial" | "refresh" | "silent") => {
    const seq = ++loadSeqRef.current;
    if (mode === "refresh") setRefreshing(true);
    if (mode === "initial" && !hasDataRef.current) setLoading(true);
    try {
      const [exchangesData, notifications] = await Promise.all([
        fetchExchanges(),
        fetchNotifications(50),
      ]);
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      hasDataRef.current = true;
      setData({ ...exchangesData, notifications });
      setError(null);
    } catch (err) {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      // Com dado já na tela, mantém o dado; sem dado, mostra o erro.
      if (!hasDataRef.current) setError(traduzErroTroca(err));
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const scheduleSilentReload = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void load("silent");
    }, 300);
  }, [load]);

  useEffect(() => {
    mountedRef.current = true;
    void load("initial");
    return () => {
      mountedRef.current = false;
    };
  }, [load]);

  // Voltou para a aba (ex.: pediu uma troca pelo detalhe da reserva):
  // recarrega em silêncio, sem piscar o carregamento.
  useFocusEffect(
    useCallback(() => {
      if (hasDataRef.current) void load("silent");
    }, [load]),
  );

  useEffect(() => {
    if (!supabase) return;
    let hadDisconnect = false;
    const channel = supabase
      .channel(`trocas-${channelSuffix}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "room_exchanges" },
        scheduleSilentReload,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        scheduleSilentReload,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bookings" },
        scheduleSilentReload,
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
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
    await load("refresh");
  }, [load]);

  const retry = useCallback(async () => {
    setError(null);
    await load("initial");
  }, [load]);

  const reload = useCallback(async () => {
    await load("silent");
  }, [load]);

  return { data, loading, refreshing, error, refresh, retry, reload };
}
