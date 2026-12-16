import { useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAdminData } from "../../hooks/use-admin-data";
import { Button } from "../button";
import { EmptyState } from "../EmptyState";
import { MorphingModal, MorphingModalHeader } from "../morphing-modal";
import { RoomForm } from "./room-form";

/**
 * Nova sala (1.5.0): abre no MorphingModal do BeUI, em etapas, sem
 * sair da tela — igual à Nova reserva. Administração → Salas e o
 * Novo bloqueio (sem sala cadastrada) usam este mesmo modal.
 * Fechar descarta o cadastro; abrir de novo começa do zero (key nova).
 */
export function NewRoomModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  /** Sala criada: quem abriu atualiza a lista. */
  onCreated?: (roomId: string) => void;
}) {
  // Cada abertura monta um formulário novo (etapa 1, sem resíduo).
  const [nonce, setNonce] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setNonce((n) => n + 1);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  if (!open) return null;

  return (
    <NewRoomModalContent key={nonce} onClose={onClose} onCreated={onCreated} />
  );
}

function NewRoomModalContent({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated?: (roomId: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const { data, loading, error, retry } = useAdminData();

  if (!data) {
    return (
      <MorphingModal
        view="carregando"
        onClose={onClose}
        bottomInset={insets.bottom}
        accessibilityLabel="Nova sala"
      >
        <View>
          <MorphingModalHeader title="Nova sala" />
          <EmptyState
            icon="door_open"
            title={
              loading
                ? "Carregando as modalidades…"
                : "Não foi possível carregar"
            }
            description={
              loading
                ? "Um instante."
                : (error ?? "Sem as modalidades não dá para cadastrar a sala.")
            }
          />
          {!loading ? (
            <Button
              size="lg"
              className="mt-4 w-full"
              onPress={() => void retry()}
            >
              Tentar de novo
            </Button>
          ) : null}
          <Text className="mt-3 px-1 text-center text-sm text-muted">
            Feche e tente de novo em instantes.
          </Text>
        </View>
      </MorphingModal>
    );
  }

  return (
    <RoomForm
      presentation="modal"
      roomTypes={data.roomTypes}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}
