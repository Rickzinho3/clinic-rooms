import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { EmptyState } from "../../src/components/EmptyState";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { supabase } from "../../src/lib/supabase";
import type { Room } from "../../src/lib/types";

export default function Salas() {
  const [salas, setSalas] = useState<Room[] | null>(null);
  const [erroBanco, setErroBanco] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      if (!supabase) return;
      const { data, error } = await supabase
        .from("rooms")
        .select("*")
        .order("name");
      if (!ativo) return;
      if (error) setErroBanco(true);
      else setSalas((data as Room[]) ?? []);
    })();
    return () => {
      ativo = false;
    };
  }, []);

  return (
    <Screen title="Salas" subtitle="Os ambientes da clínica e o que cada um atende.">
      {salas && salas.length > 0 ? (
        salas.map((sala) => (
          <View
            key={sala.id}
            className="flex-row items-center gap-4 rounded-3xl bg-surface p-5"
          >
            <MaterialSymbol name="meeting_room" size={28} />
            <View className="flex-1">
              <Text className="text-base font-semibold text-foreground">
                {sala.name}
              </Text>
              {sala.description ? (
                <Text className="mt-0.5 text-sm text-muted">{sala.description}</Text>
              ) : null}
            </View>
            <Text className="text-xs font-medium text-muted">
              {sala.is_active ? "Ativa" : "Inativa"}
            </Text>
          </View>
        ))
      ) : (
        <EmptyState
          icon="door_open"
          title={erroBanco ? "Banco ainda não aplicado" : "Nenhuma sala cadastrada ainda"}
          description={
            erroBanco
              ? "A estrutura do Supabase ainda não foi aplicada neste projeto. Veja docs/backend.md."
              : "A administração cadastra as salas e liga cada uma às modalidades que ela atende. Assim que existirem salas, elas aparecem aqui."
          }
          phase={erroBanco ? "Fase 2 · aplicar migration" : "Cadastro pela administração"}
        />
      )}
    </Screen>
  );
}
