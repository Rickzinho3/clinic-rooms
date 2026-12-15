import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import {
  downloadAndInstallUpdate,
  formatFileSize,
  type AppUpdateInfo,
  type DownloadProgress,
} from "../lib/app-update";
import { useAppTheme } from "../lib/theme-provider";
import { MaterialSymbol } from "./MaterialSymbol";
import { toast } from "./toast";

/**
 * Card de nova versão com download dentro do app — mesmo desenho do
 * card do Orbit (título, subtítulo com o caminho em Configurações,
 * barra de progresso com porcentagem, Depois / Baixar agora e tamanho
 * do download), com as cores do tema branco + verde/Personalização.
 * Usado no modal ao abrir e em Configurações → Atualizações.
 */
export function AppUpdateCard({
  update,
  onLater,
  showSettingsHint = false,
}: {
  update: AppUpdateInfo;
  onLater?: () => void;
  /** No modal, indica onde baixar depois; na tela de Atualizações, não. */
  showSettingsHint?: boolean;
}) {
  const { colors } = useAppTheme();
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<{ cancel?: () => Promise<void> }>({});
  const downloading = progress !== null && !done;

  async function start() {
    setDone(false);
    setError(null);
    setProgress({ fraction: 0, written: 0, total: update.size ?? 0 });
    try {
      await downloadAndInstallUpdate(update, setProgress, cancelRef.current);
      setDone(true);
      toast("Download concluído", {
        status: "success",
        description:
          "Confirme a instalação na tela do Android. Se ele pedir permissão para instalar apps, permita para o Superar.",
      });
    } catch (downloadError) {
      setProgress(null);
      const message =
        downloadError instanceof Error
          ? downloadError.message
          : String(downloadError);
      setError(message);
      toast("Não foi possível baixar a atualização", {
        status: "error",
        description: message,
      });
    }
  }

  async function cancel() {
    await cancelRef.current.cancel?.();
    setProgress(null);
  }

  const fraction = done ? 1 : (progress?.fraction ?? 0);

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primarySoft,
          }}
        >
          <MaterialSymbol name="download" size={24} color={colors.primary} />
        </View>
        <Text
          accessibilityRole="header"
          style={{
            flex: 1,
            fontSize: 20,
            fontWeight: "700",
            color: colors.foreground,
          }}
        >
          {downloading
            ? "Baixando..."
            : done
              ? "Download concluído"
              : `Superar ${update.version} já disponível`}
        </Text>
      </View>

      {!downloading && !done && (
        <Text style={{ fontSize: 14, lineHeight: 20, color: colors.muted }}>
          {showSettingsHint ? (
            <>
              A versão {update.version} do Superar já saiu, baixe agora ou
              depois em:{"\n"}
              <Text style={{ fontWeight: "700", color: colors.primary }}>
                Configurações &gt; Atualizações.
              </Text>
            </>
          ) : (
            `A versão ${update.version} do Superar já saiu. Baixe e instale por cima da atual — seus dados e login continuam.`
          )}
        </Text>
      )}

      {progress && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View
            style={{
              flex: 1,
              height: 8,
              borderRadius: 4,
              overflow: "hidden",
              backgroundColor: colors.primarySoft,
            }}
          >
            <View
              style={{
                width: `${Math.round(fraction * 100)}%`,
                height: "100%",
                borderRadius: 4,
                backgroundColor: colors.primary,
              }}
            />
          </View>
          <Text
            style={{
              fontSize: 14,
              fontWeight: "600",
              color: colors.foreground,
              minWidth: 44,
              textAlign: "right",
            }}
          >
            {Math.round(fraction * 100)}%
          </Text>
        </View>
      )}

      {error && !downloading ? (
        <Text style={{ fontSize: 13, lineHeight: 18, color: colors.destructive }}>
          {error}
        </Text>
      ) : null}

      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
        {downloading ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void cancel()}
            style={{
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 999,
            }}
          >
            <Text style={{ fontWeight: "600", color: colors.primary }}>
              Cancelar
            </Text>
          </Pressable>
        ) : (
          <>
            {onLater && (
              <Pressable
                accessibilityRole="button"
                onPress={onLater}
                style={{
                  paddingHorizontal: 18,
                  paddingVertical: 10,
                  borderRadius: 999,
                }}
              >
                <Text style={{ fontWeight: "600", color: colors.primary }}>
                  Depois
                </Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => void start()}
              style={{
                paddingHorizontal: 20,
                paddingVertical: 10,
                borderRadius: 999,
                backgroundColor: colors.primary,
              }}
            >
              <Text style={{ fontWeight: "700", color: colors.onPrimary }}>
                {done ? "Baixar de novo" : "Baixar agora"}
              </Text>
            </Pressable>
          </>
        )}
      </View>

      {!downloading && update.size ? (
        <Text style={{ fontSize: 12, color: colors.muted }}>
          Tamanho do download: {formatFileSize(update.size)}.
        </Text>
      ) : null}
    </View>
  );
}
