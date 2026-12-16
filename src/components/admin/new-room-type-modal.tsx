import { useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAdminData } from "../../hooks/use-admin-data";
import { Button } from "../button";
import { EmptyState } from "../EmptyState";
import { MorphingModal, MorphingModalHeader } from "../morphing-modal";
import { RoomTypeForm } from "./room-type-form";

/** Nova modalidade (1.6.0): MorphingModal em etapas, igual à Nova sala. */
export function NewRoomTypeModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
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
    <NewRoomTypeModalContent key={nonce} onClose={onClose} onCreated={onCreated} />
  );
}

function NewRoomTypeModalContent({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { data, loading, error, retry } = useAdminData();
  if (!data) {
    return (
      <MorphingModal
        view="carregando"
        onClose={onClose}
        bottomInset={insets.bottom}
        dragHandleOnly
        accessibilityLabel="Nova modalidade"
      >
        <View>
          <MorphingModalHeader title="Nova modalidade" />
          <EmptyState
            icon="category"
            title={loading ? "Carregando…" : "Não foi possível carregar"}
            description={
              loading ? "Um instante." : (error ?? "Tente de novo em instantes.")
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
  const nextSortOrder =
    data.roomTypes.reduce((max, t) => Math.max(max, t.sort_order), 0) + 1;
  return (
    <RoomTypeForm
      presentation="modal"
      nextSortOrder={nextSortOrder}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}
