import { useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../lib/auth";
import type { DayKey } from "../lib/dates";
import { BookingForm } from "./booking-form";
import { Button } from "./button";
import { EmptyState } from "./EmptyState";
import { MorphingModal, MorphingModalHeader } from "./morphing-modal";

/**
 * Nova reserva (1.4.0): abre no MorphingModal do BeUI, em etapas,
 * sem sair da tela — Agenda, dock (+) e Salas usam este mesmo modal.
 * Fechar descarta o cadastro; abrir de novo começa do zero (key nova).
 */
export function NewBookingModal({
  open,
  initialDay,
  initialRoomId,
  onClose,
  onCreated,
}: {
  open: boolean;
  initialDay?: DayKey;
  initialRoomId?: string;
  onClose: () => void;
  /** Reserva criada: quem abriu mostra o dia na agenda. */
  onCreated?: (day: DayKey) => void;
}) {
  const { profile, profileError, refreshProfile } = useAuth();
  const insets = useSafeAreaInsets();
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

  if (!profile) {
    return (
      <MorphingModal
        view="perfil"
        onClose={onClose}
        bottomInset={insets.bottom}
        accessibilityLabel="Nova reserva"
      >
        <View>
          <MorphingModalHeader title="Nova reserva" />
          <EmptyState
            icon="badge"
            title={profileError ? "Perfil não carregado" : "Carregando seu perfil…"}
            description={
              profileError
                ? "Sem o perfil não dá para reservar em seu nome."
                : "Um instante."
            }
          />
          {profileError ? (
            <Button
              size="lg"
              className="mt-4 w-full"
              onPress={() => void refreshProfile()}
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
    <BookingForm
      key={nonce}
      presentation="modal"
      initialDay={initialDay}
      initialRoomId={initialRoomId}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}
