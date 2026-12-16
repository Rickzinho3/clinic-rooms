import { Redirect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";

import { AppUpdateCard } from "../../src/components/AppUpdateCard";
import { BootScreen } from "../../src/components/BootScreen";
import { Button } from "../../src/components/button";
import { GroupedRow, GroupedSection } from "../../src/components/grouped";
import { Screen } from "../../src/components/Screen";
import {
  compareVersions,
  currentAppVersion,
  fetchLatestAppUpdate,
  type AppUpdateInfo,
} from "../../src/lib/app-update";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import { useAppTheme } from "../../src/lib/theme-provider";

type Estado =
  | { tipo: "verificando" }
  | { tipo: "atualizado"; ultima: string }
  | { tipo: "nova"; update: AppUpdateInfo }
  | { tipo: "erro"; mensagem: string };

/**
 * Configurações → Atualizações (0.35.0, mesmo sistema do Orbit):
 * verifica a release mais recente do clinic-rooms no GitHub e, se ela
 * for mais nova que a instalada, mostra o card para baixar e instalar
 * aqui mesmo. É também onde a atualização dispensada no modal ao
 * abrir continua disponível. Sem OTA: cada versão é um APK novo.
 */
export default function Atualizacoes() {
  const router = useRouter();
  const { loading, session } = useAuth();
  const { colors } = useAppTheme();
  const [estado, setEstado] = useState<Estado>({ tipo: "verificando" });

  const verificar = useCallback(async () => {
    setEstado({ tipo: "verificando" });
    // Tempo mínimo de busca (1.11.5): a resposta costuma voltar tão
    // rápido que o texto de status e o da última versão só piscavam.
    // Segura o estado "verificando" por pelo menos 1,2s antes de
    // mostrar o resultado, sem travar a tela.
    const inicio = Date.now();
    let resultado: Estado;
    try {
      const ultima = await fetchLatestAppUpdate();
      resultado =
        compareVersions(ultima.version, currentAppVersion) > 0
          ? { tipo: "nova", update: ultima }
          : { tipo: "atualizado", ultima: ultima.version };
    } catch (error) {
      resultado = {
        tipo: "erro",
        mensagem: error instanceof Error ? error.message : String(error),
      };
    }
    const restante = 1200 - (Date.now() - inicio);
    if (restante > 0) {
      await new Promise((resolve) => setTimeout(resolve, restante));
    }
    setEstado(resultado);
  }, []);

  useEffect(() => {
    void (async () => {
      await verificar();
    })();
  }, [verificar]);

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    <Screen title="Atualizações" onBack={() => router.back()}>
      <GroupedSection label="Aplicativo">
        <GroupedRow
          icon="android"
          label="Versão instalada"
          value={currentAppVersion}
        />
        <GroupedRow
          icon="download"
          label="Última versão publicada"
          value={
            estado.tipo === "nova"
              ? estado.update.version
              : estado.tipo === "atualizado"
                ? estado.ultima
                : estado.tipo === "verificando"
                  ? "Verificando…"
                  : "—"
          }
        />
      </GroupedSection>

      {estado.tipo === "nova" ? (
        <View
          style={{
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            padding: 20,
          }}
        >
          <AppUpdateCard update={estado.update} />
        </View>
      ) : null}

      {/* Altura reservada (1.11.0): o texto de status entra e sai
          sem empurrar o botão — era o pulo ao verificar de novo. */}
      <View style={{ minHeight: 20, justifyContent: "center" }}>
        {estado.tipo === "atualizado" ? (
          <Text className="px-1 text-center text-sm leading-5 text-muted">
            Você já está na versão mais recente do Superar.
          </Text>
        ) : estado.tipo === "erro" ? (
          <Text
            className="px-1 text-center text-sm leading-5"
            style={{ color: colors.destructive }}
          >
            Não foi possível verificar: {estado.mensagem}
          </Text>
        ) : null}
      </View>

      <Button
        size="lg"
        className="w-full"
        disableAnimation
        disabled={estado.tipo === "verificando"}
        onPress={() => void verificar()}
      >
        {estado.tipo === "verificando"
          ? "Verificando…"
          : "Verificar novamente"}
      </Button>

      <Text className="px-1 text-center text-xs leading-5 text-muted">
        Ao abrir o app, se houver uma versão nova, um aviso aparece com a
        opção de baixar agora ou depois. Baixar depois não perde a
        atualização: ela continua aqui.
      </Text>
    </Screen>
  );
}
