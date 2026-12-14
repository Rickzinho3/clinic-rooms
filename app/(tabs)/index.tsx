import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../src/components/card";
import { EmptyState } from "../../src/components/EmptyState";
import { Logo } from "../../src/components/Logo";
import { Screen } from "../../src/components/Screen";
import { useAuth } from "../../src/lib/auth";
import { APP_TAGLINE } from "../../src/lib/config";
import { supabase } from "../../src/lib/supabase";
import type { RoomType } from "../../src/lib/types";

export default function Dashboard() {
  const { profile, session } = useAuth();
  const [modalidades, setModalidades] = useState<RoomType[] | null>(null);
  const [erroBanco, setErroBanco] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      if (!supabase) return;
      const { data, error } = await supabase
        .from("room_types")
        .select("*")
        .eq("is_active", true)
        .order("sort_order");
      if (!ativo) return;
      if (error) setErroBanco(error.message);
      else setModalidades((data as RoomType[]) ?? []);
    })();
    return () => {
      ativo = false;
    };
  }, []);

  const nome = profile?.display_name ?? session?.user.email ?? "";

  return (
    <Screen title={nome ? `Olá, ${nome.split(" ")[0]}` : "Olá"} subtitle={APP_TAGLINE}>
      <View className="flex-row items-center gap-4 rounded-3xl bg-surface p-5">
        <Logo size={52} />
        <View className="flex-1">
          <Text className="text-base font-semibold text-foreground">
            Fundação pronta
          </Text>
          <Text className="mt-0.5 text-sm leading-5 text-muted">
            Login, identidade e banco seguro estão no lugar. A agenda
            compartilhada chega na próxima fase.
          </Text>
        </View>
      </View>

      {erroBanco ? (
        <EmptyState
          icon="warning"
          title="Banco ainda não aplicado"
          description="A estrutura do Supabase (supabase/migrations) ainda não foi aplicada neste projeto, então as modalidades não carregaram. Veja docs/backend.md."
          phase="Fase 2 · aplicar migration"
        />
      ) : modalidades && modalidades.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Modalidades de atendimento</CardTitle>
            <CardDescription>
              Cadastradas no banco; a administração liga cada sala às
              modalidades que ela atende.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <View className="flex-row flex-wrap gap-2">
              {modalidades.map((m) => (
                <View key={m.id} className="rounded-full bg-primary-soft px-3 py-1.5">
                  <Text className="text-sm font-medium text-foreground">{m.name}</Text>
                </View>
              ))}
            </View>
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          icon="event_available"
          title="Nenhuma reserva por aqui ainda"
          description="Quando a agenda entrar, suas próximas reservas e a ocupação das salas aparecem nesta tela."
          phase="Fase 3 · agenda"
        />
      )}
    </Screen>
  );
}
