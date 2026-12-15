import { Redirect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";

import { BootScreen } from "../../src/components/BootScreen";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
} from "../../src/components/bottom-sheet";
import { Button } from "../../src/components/button";
import { GroupedRow, GroupedSection } from "../../src/components/grouped";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import { useAuth } from "../../src/lib/auth";
import {
  clearChatCache,
  getChatCacheStats,
  type ChatCacheStats,
} from "../../src/lib/chat-cache";
import { isSupabaseConfigured } from "../../src/lib/config";

/**
 * Configurações → Armazenamento (0.27.0, pedido do Henrique): gerencia
 * as mensagens locais do chat — a cópia guardada neste aparelho para
 * abrir as conversas na hora. Mostra quanto há guardado e limpa com
 * confirmação. Limpar não apaga nada do servidor nem da conversa das
 * outras pessoas; na próxima abertura o chat busca do servidor uma
 * vez e o cache se reconstrói.
 */
export default function Armazenamento() {
  const router = useRouter();
  const { loading, session } = useAuth();
  const userId = session?.user.id;
  const [stats, setStats] = useState<ChatCacheStats | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setStats(await getChatCacheStats(userId));
  }, [userId]);

  useEffect(() => {
    void (async () => {
      await refresh();
    })();
  }, [refresh]);

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  const empty = !stats || (stats.conversations === 0 && stats.messages === 0);

  async function onClear() {
    if (!userId || clearing) return;
    setClearing(true);
    await clearChatCache(userId);
    setClearing(false);
    setConfirmOpen(false);
    await refresh();
    toast("Mensagens locais apagadas", {
      description:
        "Na próxima abertura, o chat busca as conversas do servidor.",
      status: "success",
    });
  }

  return (
    <Screen title="Armazenamento" onBack={() => router.back()}>
      <GroupedSection label="Mensagens locais">
        <GroupedRow
          icon="forum"
          label="Conversas guardadas"
          value={stats ? String(stats.conversations) : "…"}
        />
        <GroupedRow
          icon="chat_bubble"
          label="Mensagens guardadas"
          value={stats ? String(stats.messages) : "…"}
        />
        <GroupedRow
          icon="storage"
          label="Espaço usado"
          value={stats ? formatBytes(stats.bytes) : "…"}
        />
      </GroupedSection>

      <Text className="px-1 text-center text-xs leading-5 text-muted">
        É uma cópia das conversas guardada só neste aparelho, para o chat
        abrir na hora sem tela de carregando. Limpar não apaga nada do
        servidor nem da conversa das outras pessoas — na próxima abertura
        o app busca tudo de novo e guarda outra cópia.
      </Text>

      <Button
        size="lg"
        variant="destructive"
        className="w-full"
        disabled={empty || clearing}
        onPress={() => setConfirmOpen(true)}
      >
        Limpar mensagens locais
      </Button>

      <BottomSheet
        open={confirmOpen}
        onClose={() => {
          if (!clearing) setConfirmOpen(false);
        }}
        accessibilityLabel="Limpar mensagens locais"
        labels={{ close: "Fechar", handle: "Alça da folha" }}
      >
        <BottomSheetHeader
          title="Limpar mensagens locais?"
          description="Apaga só a cópia guardada neste aparelho. As conversas continuam no servidor e para as outras pessoas; na próxima abertura o chat carrega do servidor uma vez."
        />
        <BottomSheetScrollView contentContainerClassName="px-5 pb-10">
          <View className="gap-3">
            <Button
              size="lg"
              variant="destructive"
              className="w-full"
              disabled={clearing}
              onPress={() => void onClear()}
            >
              {clearing ? "Limpando…" : "Limpar mensagens locais"}
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full"
              disabled={clearing}
              onPress={() => setConfirmOpen(false)}
            >
              Cancelar
            </Button>
          </View>
        </BottomSheetScrollView>
      </BottomSheet>
    </Screen>
  );
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
