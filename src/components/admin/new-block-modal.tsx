import { useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAdminData } from "../../hooks/use-admin-data";
import type { Profile } from "../../lib/types";
import { Button } from "../button";
import { EmptyState } from "../EmptyState";
import { MorphingModal, MorphingModalHeader } from "../morphing-modal";
import { BlockForm } from "./block-form";

/** Novo bloqueio (1.6.0): MorphingModal em etapas, igual à Nova sala. */
export function NewBlockModal({
  open,
  currentUser,
  initialRoomId,
  onClose,
  onCreated,
}: {
  open: boolean;
  currentUser: Profile;
  initialRoomId?: string;
  onClose: () => void;
  onCreated?: () => void;
}) {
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
    <NewBlockModalContent
      key={nonce}
      currentUser={currentUser}
      initialRoomId={initialRoomId}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

function NewBlockModalContent({
  currentUser,
  initialRoomId,
  onClose,
  onCreated,
}: {
  currentUser: Profile;
  initialRoomId?: string;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { data, loading, error, refresh, retry } = useAdminData();
  if (!data) {
    return (
      <MorphingModal
        view="carregando"
        onClose={onClose}
        bottomInset={insets.bottom}
        dragHandleOnly
        accessibilityLabel="Novo bloqueio"
      >
        <View>
          <MorphingModalHeader title="Novo bloqueio" />
          <EmptyState
            icon="block"
            title={loading ? "Carregando as salas…" : "Não foi possível carregar"}
            description={
              loading
                ? "Um instante."
                : (error ?? "Sem as salas não dá para criar o bloqueio.")
            }
          />
          {!loading ? (
            <Button size="lg" className="mt-4 w-full" onPress={() => void retry()}>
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
    <BlockForm
      presentation="modal"
      rooms={data.rooms}
      currentUser={currentUser}
      initialRoomId={initialRoomId}
      onRoomCreated={() => void refresh()}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}
