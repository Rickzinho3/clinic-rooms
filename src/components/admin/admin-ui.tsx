import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, type ReactNode } from "react";
import { Text, useColorScheme, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../../lib/auth";
import { isSupabaseConfigured } from "../../lib/config";
import { palette } from "../../lib/theme";
import type { Profile } from "../../lib/types";
import { BootScreen } from "../BootScreen";
import {
  BottomSheet,
  BottomSheetHeader,
  BottomSheetScrollView,
} from "../bottom-sheet";
import { Button } from "../button";
import { EmptyState } from "../EmptyState";
import { MaterialSymbol, type MaterialSymbolName } from "../MaterialSymbol";
import { Switch } from "../switch";

/**
 * Peças compartilhadas da administração (fase 6): portão de acesso,
 * confirmação destrutiva, selos de status e seções de formulário.
 * A barreira real é a RLS no banco — aqui é só a experiência: profissional
 * não vê a entrada e, se chegar à rota, recebe a explicação e volta.
 */

/**
 * true enquanto a tela está em foco. Formulário que salva de forma
 * assíncrona só chama router.back() se ainda estiver em foco — se a admin
 * já voltou manualmente, o sucesso não desempilha a tela seguinte.
 */
export function useFocusedRef() {
  const focusedRef = useRef(true);
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      return () => {
        focusedRef.current = false;
      };
    }, []),
  );
  return focusedRef;
}

export function isAdminProfile(profile: Profile | null): boolean {
  return profile?.role === "admin" && profile?.status === "ativo";
}

/**
 * Envolve uma tela de administração: sessão, perfil e papel conferidos
 * antes de renderizar. `children` recebe o perfil da admin ativa.
 */
export function AdminGate({
  children,
}: {
  children: (profile: Profile) => ReactNode;
}) {
  const router = useRouter();
  const { loading, session, profile, profileError, refreshProfile } = useAuth();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  if (!session) return <Redirect href="/(auth)/login" />;

  if (!profile) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
        <View className="flex-1 justify-center px-5">
          <Text className="text-center text-base font-semibold text-foreground">
            {profileError
              ? "Não foi possível carregar seu perfil."
              : "Carregando seu perfil…"}
          </Text>
          {profileError ? (
            <>
              <Text className="mt-2 text-center text-sm leading-5 text-muted">
                Sem o perfil não dá para confirmar o acesso de administração.
                Tente de novo ou fale com a administração.
              </Text>
              <View className="mt-4 gap-2">
                <Button
                  size="lg"
                  className="w-full"
                  onPress={() => void refreshProfile()}
                >
                  Tentar de novo
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full"
                  onPress={() => router.replace("/perfil")}
                >
                  Voltar ao Perfil
                </Button>
              </View>
            </>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  if (!isAdminProfile(profile)) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
        <View className="flex-1 justify-center px-5">
          <EmptyState
            icon="admin_panel_settings"
            title="Área da administração"
            description={
              profile.status !== "ativo"
                ? "Sua conta está inativa no momento. Fale com a administração para reativar o acesso."
                : "Salas, modalidades, profissionais e bloqueios são gerenciados pela administração. Sua agenda e suas reservas continuam nas abas Agenda e Salas."
            }
          />
          <View className="mt-4">
            <Button
              size="lg"
              className="w-full"
              onPress={() => router.replace("/perfil")}
            >
              Voltar ao Perfil
            </Button>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return <>{children(profile)}</>;
}

/** Selo Ativa/Inativa (ou Ativo/Inativo) para listas da administração. */
export function ActivePill({
  active,
  feminine = true,
}: {
  active: boolean;
  feminine?: boolean;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const label = active
    ? feminine
      ? "Ativa"
      : "Ativo"
    : feminine
      ? "Inativa"
      : "Inativo";
  return (
    <View
      className={`flex-row items-center gap-1.5 self-start rounded-full px-2.5 py-1 ${
        active ? "bg-primary-soft" : "bg-surface-muted"
      }`}
    >
      <MaterialSymbol
        name={active ? "check_circle" : "block"}
        size={14}
        color={active ? colors.primary : colors.muted}
        filled={active}
      />
      <Text className="text-xs font-semibold text-foreground">{label}</Text>
    </View>
  );
}

/** Seção de formulário no padrão dos cards do app. */
export function FormSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View className="rounded-3xl bg-surface p-5">
      <Text className="text-base font-bold text-foreground">{title}</Text>
      {hint ? (
        <Text className="mt-1 text-sm leading-5 text-muted">{hint}</Text>
      ) : null}
      <View className="mt-4">{children}</View>
    </View>
  );
}

/** Linha com switch BeUI (ativa/inativa etc.), no padrão da repetição. */
export function SwitchRow({
  icon,
  title,
  description,
  checked,
  onCheckedChange,
  disabled = false,
}: {
  icon: MaterialSymbolName;
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  return (
    <View className={`flex-row items-center gap-3 ${disabled ? "opacity-50" : ""}`}>
      <MaterialSymbol name={icon} size={22} color={colors.primary} />
      <View className="flex-1">
        <Text className="text-sm font-semibold text-foreground">{title}</Text>
        <Text className="text-xs leading-4 text-muted">{description}</Text>
      </View>
      <Switch
        accessibilityLabel={title}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
      />
    </View>
  );
}

/** Aviso informativo dentro de formulário/lista. */
export function InfoCard({
  icon = "info",
  children,
}: {
  icon?: MaterialSymbolName;
  children: ReactNode;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  return (
    <View className="flex-row items-start gap-2.5 rounded-3xl bg-primary-soft p-4">
      <MaterialSymbol name={icon} size={20} color={colors.primary} />
      <Text className="flex-1 text-sm leading-5 text-foreground">{children}</Text>
    </View>
  );
}

/** Erro de formulário já traduzido, sem perder o preenchimento. */
export function FormError({ message }: { message: string | null }) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  if (!message) return null;
  return (
    <View
      accessibilityRole="alert"
      className="flex-row items-start gap-2.5 rounded-3xl bg-surface p-4"
    >
      <MaterialSymbol name="warning" size={20} color={colors.destructive} />
      <Text className="flex-1 text-sm leading-5 text-foreground">{message}</Text>
    </View>
  );
}

/**
 * Confirmação em folha inferior para ações destrutivas/irreversíveis
 * (excluir sala/modalidade/bloqueio), no padrão do cancelamento de reserva.
 */
export function ConfirmSheet({
  open,
  title,
  description,
  confirmLabel,
  busyLabel,
  busy = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      accessibilityLabel={title}
      labels={{ close: "Fechar", handle: "Alça da folha" }}
    >
      <BottomSheetHeader title={title} description={description} />
      <BottomSheetScrollView contentContainerClassName="px-5 pb-8">
        <View className="gap-2">
          <Button
            size="lg"
            className="w-full"
            disabled={busy}
            onPress={onConfirm}
          >
            {busy ? busyLabel : confirmLabel}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="w-full"
            disabled={busy}
            onPress={onClose}
          >
            Voltar sem excluir
          </Button>
        </View>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
