import { useEffect, useState } from "react";
import { Modal, View } from "react-native";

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
    const timer = setTimeout(() => {
      checkForAppUpdate()
        .then((found) => {
          if (!cancelled && found) setUpdate(found);
        })
        .catch(() => {});
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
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
