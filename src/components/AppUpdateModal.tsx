import { useEffect, useState } from "react";
import { AppState, Modal, View } from "react-native";

import {
  checkForAppUpdate,
  dismissAppUpdate,
  type AppUpdateInfo,
} from "../lib/app-update";
import { useAppTheme } from "../lib/theme-provider";
import { AppUpdateCard } from "./AppUpdateCard";

/**
 * Modal de nova versão ao abrir o app (igual ao Orbit). "Depois"
 * dispensa só aquela versão; a atualização continua disponível em
 * Configurações → Atualizações. Falha de rede aqui é silenciosa de
 * propósito: quem abre o app não pode ser bloqueado por isso — o erro
 * real aparece na tela de Atualizações, ao verificar manualmente.
 */
export function AppUpdateModal() {
  const { colors } = useAppTheme();
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = (notify: boolean) => {
      checkForAppUpdate({ notify })
        .then((found) => {
          if (!cancelled && found) setUpdate(found);
        })
        .catch(() => {});
    };
    const timer = setTimeout(() => check(false), 1500);
    // Voltou ao primeiro plano (1.17.0): se uma versão nova saiu
    // enquanto o app estava em segundo plano, avisa por notificação
    // local (uma vez por versão) e mostra o modal se não dispensado.
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      const returned =
        previousState !== "active" && next === "active";
      previousState = next;
      if (returned) check(true);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  if (!update) return null;

  async function later() {
    if (update) await dismissAppUpdate(update.version);
    setUpdate(null);
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => void later()}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.5)",
          justifyContent: "center",
          padding: 20,
        }}
      >
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 20,
          }}
        >
          <AppUpdateCard
            update={update}
            onLater={() => void later()}
            showSettingsHint
          />
        </View>
      </View>
    </Modal>
  );
}
