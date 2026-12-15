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
 * Configurações: card da usuária no topo e módulos agrupados na ordem
 * das configurações do Orbit (1.1.1) — Aplicativo (Personalização,
 * Notificações e Armazenamento, onde ficam também os arquivos de
 * atualização), Administração (só admin ativa), Conta (senha; foto e
 * nome no card acima) e Sobre (Atualizações, Changelog e Sobre o
 * App). Nenhum módulo inventado nem removido: só os que o app
 * realmente tem, reorganizados. A rota continua perfil.tsx para não
 * quebrar links.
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

      <GroupedSection label="Aplicativo">
        <GroupedRow
          icon="palette"
          label="Personalização"
          chevron
          onPress={() => router.push("/configuracoes/personalizacao")}
        />
        <GroupedRow
          icon="notifications"
          label="Notificações"
          chevron
          onPress={() => router.push("/configuracoes/notificacoes")}
        />
        <GroupedRow
          icon="storage"
          label="Armazenamento"
          chevron
          onPress={() => router.push("/configuracoes/armazenamento")}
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

      <GroupedSection label="Conta">
        <GroupedRow
          icon="lock"
          label="Senha"
          chevron
          onPress={() => router.push("/configuracoes/senha")}
        />
      </GroupedSection>

      <GroupedSection label="Sobre">
        <GroupedRow
          icon="download"
          label="Atualizações"
          value={APP_VERSION}
          chevron
          onPress={() => router.push("/configuracoes/atualizacoes")}
        />
        <GroupedRow
          icon="history"
          label="Changelog"
          chevron
          onPress={() => router.push("/configuracoes/changelog")}
        />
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
