import { EmptyState } from "../../src/components/EmptyState";
import { Screen } from "../../src/components/Screen";

export default function Trocas() {
  return (
    <Screen
      title="Trocas"
      subtitle="Pedidos de troca de sala entre profissionais, sempre com aprovação."
    >
      <EmptyState
        icon="swap_horiz"
        title="Nenhum pedido de troca"
        description="Quando você pedir — ou receber — uma troca de sala, ela aparece aqui para aceitar ou recusar. A reserva original fica intacta enquanto o pedido estiver pendente."
        phase="Fase 5 · trocas"
      />
    </Screen>
  );
}
