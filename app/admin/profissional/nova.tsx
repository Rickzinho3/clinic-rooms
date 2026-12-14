import { AdminGate } from "../../../src/components/admin/admin-ui";
import { NewProfessionalForm } from "../../../src/components/admin/new-professional-form";

/** Administração → Nova profissional (cadastro pelo app, 0.18.0). */
export default function NovaProfissional() {
  return <AdminGate>{() => <NewProfessionalForm />}</AdminGate>;
}
