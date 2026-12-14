import { Redirect } from "expo-router";

/**
 * Rota antiga do módulo "Nome de exibição" (removido na 0.12.0):
 * o nome agora se edita junto com a foto em Editar perfil.
 */
export default function NomeDeExibicao() {
  return <Redirect href="/configuracoes/perfil" />;
}
