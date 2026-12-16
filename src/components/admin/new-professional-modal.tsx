import { useState } from "react";

import { NewProfessionalForm } from "./new-professional-form";

/**
 * Nova profissional (1.6.0): MorphingModal em etapas, igual à Nova
 * reserva/sala. Fechar descarta; abrir de novo começa do zero.
 */
export function NewProfessionalModal({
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
    <NewProfessionalForm
      key={nonce}
      presentation="modal"
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}
