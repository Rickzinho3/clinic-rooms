import { EmptyState } from "../../src/components/EmptyState";
import { Screen } from "../../src/components/Screen";

export default function Agenda() {
  return (
    <Screen
      title="Agenda"
      subtitle="A ocupação de todas as salas, atualizada em tempo real."
    >
      <EmptyState
        icon="calendar_month"
        title="Agenda compartilhada em construção"
        description="Aqui entram a visão diária e semanal, os filtros por sala, modalidade e profissional, e os horários livres, ocupados e bloqueados. Nenhum dado de paciente — só profissional, sala e período."
        phase="Fase 3 · agenda"
      />
    </Screen>
  );
}
