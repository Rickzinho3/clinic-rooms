import { useRouter } from "expo-router";
import { Text } from "react-native";

import { isAdminProfile } from "../../src/components/admin/admin-ui";
import {
  GroupedCard,
  GroupedRow,
  GroupedSection,
  UserCard,
} from "../../src/components/grouped";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import { useAuth } from "../../src/lib/auth";
import { APP_VERSION } from "../../src/lib/config";
import { roleLabel } from "../../src/lib/types";

/**
 * Configurações (lapidação 0.8.0): card da usuária no topo e módulos
 * agrupados, cada um com sua página — Conta (senha; foto e nome no card acima), Aplicativo
 * (Personalização de tema/cor e Armazenamento), Administração
 * (só admin ativa, direto nas páginas existentes) e Sobre. Nenhum módulo
 * inventado: só o que o app realmente tem. A rota continua perfil.tsx
 * para não quebrar links.
 */
export default function Configuracoes() {
  const router = useRouter();
  const { profile, profileError, session, signOut } = useAuth();

  async function onSignOut() {
    await signOut();
    toast("Você saiu da conta", { status: "info" });
  }

  const papel = profile ? roleLabel(profile.role) : undefined;

  return (
    <Screen dockClearance title="Configurações">
      <UserCard
        name={profile?.display_name ?? session?.user.email ?? ""}
        email={profile?.email ?? session?.user.email ?? undefined}
        role={papel}
        avatarPath={profile?.avatar_path}
        gradientName={profile?.role === "desenvolvedor"}
        onPress={
          profile ? () => router.push("/configuracoes/perfil") : undefined
        }
      />
      {profileError ? (
        <Text className="px-1 text-center text-xs leading-5 text-muted">
          Seu perfil ainda não carregou. Saia e entre de novo; se continuar,
          fale com a administração.
        </Text>
      ) : null}

      <GroupedSection label="Conta">
        <GroupedRow
          icon="lock"
          label="Senha"
          chevron
          onPress={() => router.push("/configuracoes/senha")}
        />
      </GroupedSection>

      {isAdminProfile(profile) ? (
        <GroupedSection label="Administração">
          <GroupedRow
            icon="meeting_room"
            label="Salas"
            chevron
            onPress={() => router.push("/admin/salas")}
          />
          <GroupedRow
            icon="category"
            label="Modalidades"
            chevron
            onPress={() => router.push("/admin/modalidades")}
          />
          <GroupedRow
            icon="group"
            label="Profissionais"
            chevron
            onPress={() => router.push("/admin/profissionais")}
          />
          <GroupedRow
            icon="block"
            label="Bloqueios"
            chevron
            onPress={() => router.push("/admin/bloqueios")}
          />
        </GroupedSection>
      ) : null}

      <GroupedSection label="Aplicativo">
        <GroupedRow
          icon="palette"
          label="Personalização"
          chevron
          onPress={() => router.push("/configuracoes/personalizacao")}
        />
        <GroupedRow
          icon="storage"
          label="Armazenamento"
          chevron
          onPress={() => router.push("/configuracoes/armazenamento")}
        />
        <GroupedRow
          icon="download"
          label="Atualizações"
          value={APP_VERSION}
          chevron
          onPress={() => router.push("/configuracoes/atualizacoes")}
        />
      </GroupedSection>

      <GroupedSection label="Sobre">
        <GroupedRow
          icon="info"
          label="Sobre o App"
          // value={APP_VERSION}
          chevron
          onPress={() => router.push("/configuracoes/sobre")}
        />
      </GroupedSection>

      <GroupedCard>
        <GroupedRow
          icon="logout"
          label="Sair da conta"
          destructive
          onPress={() => void onSignOut()}
        />
      </GroupedCard>
    </Screen>
  );
}
