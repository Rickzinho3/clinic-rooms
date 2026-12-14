import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

import { toast } from "../components/toast";
import {
  fetchAdminData,
  traduzErroAdmin,
  type AdminData,
} from "../lib/admin";

/**
 * Dados da administração (fase 6) com recarga ao voltar ao foco e
 * pull-to-refresh. Sem cache nem Realtime aqui de propósito: formulário de
 * edição não pode ser remontado por uma recarga no meio do preenchimento.
 * Quem já está na Agenda/Salas recebe salas e bloqueios pelo Realtime
 * existente; as mutações daqui invalidam o cache da agenda.
 */
export interface UseAdminData {
  data: AdminData | null;
  /** Primeira carga (sem dado para mostrar). */
  loading: boolean;
  refreshing: boolean;
  /** Erro traduzido (pt-BR) da última tentativa, se não há dado para mostrar. */
  error: string | null;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
}

export function useAdminData(): UseAdminData {
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const hasDataRef = useRef(false);

  const load = useCallback(async (mode: "initial" | "refresh" | "silent") => {
    const seq = ++loadSeqRef.current;
    if (mode === "refresh") setRefreshing(true);
    if (mode === "initial") setLoading(true);
    try {
      const fresh = await fetchAdminData();
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      hasDataRef.current = true;
      setData(fresh);
      setError(null);
    } catch (err) {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      // Com dado já na tela, mantém o dado; sem dado, mostra o erro.
      // Refresh pedido pela pessoa que falha avisa — dado velho não pode
      // fingir que está atualizado.
      if (!hasDataRef.current) {
        setError(traduzErroAdmin(err));
      } else if (mode === "refresh") {
        toast("Não foi possível atualizar", {
          status: "error",
          description: traduzErroAdmin(err),
        });
      }
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // Carrega ao entrar e recarrega em silêncio ao voltar (ex.: salvou uma
  // sala no formulário e voltou para a lista).
  useFocusEffect(
    useCallback(() => {
      mountedRef.current = true;
      void load(hasDataRef.current ? "silent" : "initial");
      return () => {
        mountedRef.current = false;
      };
    }, [load]),
  );

  const refresh = useCallback(async () => {
    await load("refresh");
  }, [load]);

  const retry = useCallback(async () => {
    setError(null);
    await load("initial");
  }, [load]);

  return { data, loading, refreshing, error, refresh, retry };
}
