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

/**
 * Configurações (lapidação 0.8.0): card da usuária no topo e módulos
 * agrupados, cada um com sua página — Conta (nome, senha), Administração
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

  const papel =
    profile?.role === "admin"
      ? "Administração"
      : profile?.role === "profissional"
        ? "Profissional"
        : undefined;

  return (
    <Screen
      title="Configurações"
      subtitle="Sua conta e a clínica, num lugar só."
    >
      <UserCard
        name={profile?.display_name ?? session?.user.email ?? ""}
        email={profile?.email ?? session?.user.email ?? undefined}
        role={papel}
      />
      {profileError ? (
        <Text className="px-1 text-center text-xs leading-5 text-muted">
          Seu perfil ainda não carregou. Saia e entre de novo; se continuar,
          fale com a administração.
        </Text>
      ) : null}

      <GroupedSection label="Conta">
        <GroupedRow
          icon="badge"
          label="Nome de exibição"
          value={profile?.display_name}
          chevron
          onPress={() => router.push("/configuracoes/nome")}
        />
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

      <PasswordForm />

      {isAdminProfile(profile) ? <AdminSection /> : null}

      <View className="rounded-3xl bg-surface p-5">
        <Text className="text-sm text-muted">Fuso da clínica</Text>
        <Text className="mt-0.5 text-base font-medium text-foreground">
          {CLINIC_TIME_ZONE}
        </Text>
        <Text className="mt-4 text-sm text-muted">Versão do app</Text>
        <Text className="mt-0.5 text-base font-medium text-foreground">
          {APP_NAME} {APP_VERSION}
        </Text>
      </View>

      <Button variant="destructive" className="w-full" size="lg" onPress={onSignOut}>
        Sair da conta
      </Button>
    </Screen>
  );
}

function DisplayNameForm({
  initialName,
  onSaved,
}: {
  initialName: string;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changed = name.trim() !== initialName.trim();

  async function onSave() {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Use pelo menos 2 caracteres.");
      return;
    }
    if (trimmed.length > 80) {
      setError("Use no máximo 80 caracteres.");
      return;
    }
    if (!supabase) {
      toast("Supabase não configurado", { status: "error" });
      return;
    }
    setSaving(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc("update_my_display_name", {
      p_display_name: trimmed,
    });
    if (rpcError) {
      setSaving(false);
      toast("Não foi possível salvar o nome", {
        description: traduzErroDados(rpcError),
        status: "error",
      });
      return;
    }
    await onSaved();
    setSaving(false);
    toast("Nome atualizado", { status: "success" });
  }

  return (
    <View className="rounded-3xl bg-surface p-5">
      <Text className="text-base font-semibold text-foreground">
        Nome de exibição
      </Text>
      <Text className="mt-0.5 text-sm leading-5 text-muted">
        É o nome que aparece na agenda compartilhada.
      </Text>
      <View className="mt-4">
        <Input
          label="Nome"
          value={name}
          onChangeText={setName}
          placeholder="Seu nome"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          error={error ?? undefined}
          reserveErrorLine
          leftIcon={({ size, color }) => (
            <MaterialSymbol name="person" size={size} color={color} />
          )}
        />
      </View>
      <Button size="lg" className="w-full" onPress={onSave} disabled={saving || !changed}>
        {saving ? "Salvando…" : "Salvar nome"}
      </Button>
    </View>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSave() {
    if (password.length < 6) {
      setError("A nova senha precisa de pelo menos 6 caracteres.");
      return;
    }
    if (password !== confirmation) {
      setError("As senhas não são iguais. Confira e tente de novo.");
      return;
    }
    if (!supabase) {
      toast("Supabase não configurado", { status: "error" });
      return;
    }
    setSaving(true);
    setError(null);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (updateError) {
      toast("Não foi possível trocar a senha", {
        description: traduzErroSenha(updateError.message),
        status: "error",
      });
      return;
    }
    setPassword("");
    setConfirmation("");
    toast("Senha atualizada", {
      description: "Use a nova senha no próximo acesso.",
      status: "success",
    });
  }

  const eyeButton = (
    <Pressable
      onPress={() => setShowPassword((v) => !v)}
      accessibilityRole="button"
      accessibilityLabel={showPassword ? "Ocultar senhas" : "Mostrar senhas"}
      hitSlop={8}
    >
      <MaterialSymbol
        name={showPassword ? "visibility_off" : "visibility"}
        style={{ color: '#fff' }}
        size={20}
      />
    </Pressable>
  );

  return (
    <View className="rounded-3xl bg-surface p-5">
      <Text className="text-base font-semibold text-foreground">
        Trocar senha
      </Text>
      <Text className="mt-0.5 text-sm leading-5 text-muted">
        Pelo menos 6 caracteres. Você continua conectada neste aparelho.
      </Text>
      <View className="mt-4 gap-3">
        <Input
          label="Nova senha"
          value={password}
          onChangeText={setPassword}
          placeholder="Nova senha"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          leftIcon={({ size, color }) => (
            <MaterialSymbol name="lock" size={size} color={color} />
          )}
          rightIcon={eyeButton}
        />
        <Input
          label="Confirmar nova senha"
          value={confirmation}
          onChangeText={setConfirmation}
          placeholder="Repita a nova senha"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          error={error ?? undefined}
          reserveErrorLine
          leftIcon={({ size, color }) => (
            <MaterialSymbol name="lock" size={size} color={color} />
          )}
          onSubmitEditing={onSave}
          returnKeyType="go"
        />
      </View>
      <Button
        size="lg"
        onPress={onSave}
        className="w-full"
        disabled={saving || !password || !confirmation}
      >
        {saving ? "Trocando…" : "Trocar senha"}
      </Button>
    </View>
  );
}

function traduzErroSenha(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("password should be at least") || m.includes("weak")) {
    return "Senha fraca demais para as regras do servidor. Use uma senha mais longa.";
  }
  if (m.includes("same as") || m.includes("different from")) {
    return "A nova senha precisa ser diferente da atual.";
  }
  if (
    m.includes("reauthentication") ||
    m.includes("session") ||
    m.includes("jwt") ||
    m.includes("token")
  ) {
    return "Sua sessão expirou. Saia, entre de novo e tente outra vez.";
  }
  if (m.includes("rate limit") || m.includes("too many")) {
    return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  }
  return "Não foi possível trocar a senha agora. Tente de novo em instantes.";
}

/** Entrada da administração (fase 6) — só aparece para a admin ativa. */
function AdminSection() {
  const router = useRouter();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const items: { href: Href; icon: MaterialSymbolName; label: string; hint: string }[] = [
    {
      href: "/admin/salas",
      icon: "meeting_room",
      label: "Salas",
      hint: "Cadastrar e ligar modalidades",
    },
    {
      href: "/admin/modalidades",
      icon: "category",
      label: "Modalidades",
      hint: "Tipos de atendimento",
    },
    {
      href: "/admin/profissionais",
      icon: "group",
      label: "Profissionais",
      hint: "Papel e status de acesso",
    },
    {
      href: "/admin/bloqueios",
      icon: "block",
      label: "Bloqueios",
      hint: "Sala fora da agenda por um período",
    },
  ];
  return (
    <View className="rounded-3xl bg-surface p-5">
      <View className="flex-row items-center gap-2.5">
        <MaterialSymbol name="admin_panel_settings" size={24} color={colors.primary} />
        <Text className="flex-1 text-base font-semibold text-foreground">
          Administração
        </Text>
      </View>
      <Text className="mt-1 text-sm leading-5 text-muted">
        Só você, como administração, vê esta seção.
      </Text>
      <View className="mt-4 gap-2">
        {items.map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            accessibilityLabel={`${item.label}. ${item.hint}`}
            onPress={() => router.push(item.href)}
            className="flex-row items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3 active:opacity-70"
          >
            <MaterialSymbol name={item.icon} size={22} color={colors.primary} />
            <View className="flex-1">
              <Text className="text-sm font-semibold text-foreground">
                {item.label}
              </Text>
              <Text className="mt-0.5 text-xs text-muted">{item.hint}</Text>
            </View>
            <MaterialSymbol name="chevron_right" size={20} color={colors.muted} />
          </Pressable>
        ))}
      </View>
      <View className="mt-4">
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onPress={() => router.push("/admin")}
        >
          Abrir administração
        </Button>
      </View>
    </View>
  );
}
