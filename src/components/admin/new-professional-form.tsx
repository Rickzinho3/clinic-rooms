import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { invalidateAgendaCache } from "../../hooks/use-agenda-data";
import { useKeyboardHeight } from "../../hooks/use-keyboard-height";
import { createProfessional, traduzErroAdmin } from "../../lib/admin";
import { roleLabel, type UserRole } from "../../lib/types";
import { Button } from "../button";
import { Input } from "../input";
import { MaterialSymbol } from "../MaterialSymbol";
import { MorphingModal, MorphingModalHeader } from "../morphing-modal";
import { SlideButton } from "../slide-button";
import { Screen } from "../Screen";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../select";
import { toast } from "../toast";
import { FormError, FormSection, InfoCard, useFocusedRef } from "./admin-ui";

/**
 * Nova profissional (0.18.0): cadastro pelo app, só para admin ativa.
 * Quem cria a conta é a Edge Function `criar-profissional`, que valida o
 * JWT da admin no servidor antes de usar a chave secreta — ela nunca entra
 * no celular. A senha inicial é combinada com a profissional, que troca em
 * Configurações no primeiro acesso.
 */
type ProfessionalStep = "dados" | "acesso" | "resumo";
const STEP_ORDER: ProfessionalStep[] = ["dados", "acesso", "resumo"];
const STEP_TITLES: Record<ProfessionalStep, string> = {
  dados: "Nome e e-mail",
  acesso: "Papel e senha inicial",
  resumo: "Resumo",
};

export function NewProfessionalForm({
  presentation = "page",
  onClose,
  onCreated,
}: {
  /** "modal" (1.6.0): Nova profissional em etapas no MorphingModal. */
  presentation?: "page" | "modal";
  onClose?: () => void;
  onCreated?: () => void;
} = {}) {
  const inModal = presentation === "modal";
  const [step, setStep] = useState<ProfessionalStep>("dados");
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const router = useRouter();
  const focusedRef = useFocusedRef();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("profissional");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  function nameProblem(): string | null {
    const name = displayName.trim();
    return name.length < 2 || name.length > 80
      ? "Use entre 2 e 80 caracteres."
      : null;
  }
  function emailProblem(): string | null {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase())
      ? null
      : "Confira o e-mail — é com ele que ela entra no app.";
  }
  function passwordProblem(): string | null {
    return password.length < 8
      ? "Use pelo menos 8 caracteres na senha inicial."
      : null;
  }
  const stepProblem: string | null =
    step === "dados"
      ? (nameProblem() ?? emailProblem())
      : step === "acesso"
        ? passwordProblem()
        : null;
  const stepIndex = STEP_ORDER.indexOf(step);
  function goStep(next: ProfessionalStep) {
    setFormError(null);
    setStep(next);
  }

  async function onSave() {
    if (saving) return;
    const name = displayName.trim();
    const mail = email.trim().toLowerCase();
    let valid = true;
    if (name.length < 2 || name.length > 80) {
      setNameError("Use entre 2 e 80 caracteres.");
      valid = false;
    } else setNameError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setEmailError("Confira o e-mail — é com ele que ela entra no app.");
      valid = false;
    } else setEmailError(null);
    if (password.length < 8) {
      setPasswordError("Use pelo menos 8 caracteres na senha inicial.");
      valid = false;
    } else setPasswordError(null);
    if (!valid) return;

    setFormError(null);
    setSaving(true);
    try {
      const profile = await createProfessional({
        displayName: name,
        email: mail,
        role,
        password,
      });
      invalidateAgendaCache();
      toast("Profissional cadastrada", {
        status: "success",
        description: `${profile.display_name} já pode entrar com ${profile.email} e a senha inicial.`,
      });
      if (inModal) {
        onCreated?.();
        onClose?.();
      } else if (focusedRef.current) router.back();
    } catch (err) {
      const message = traduzErroAdmin(err, "profissional");
      setFormError(message);
      toast("Não foi possível cadastrar", {
        status: "error",
        description: message,
      });
    } finally {
      setSaving(false);
    }
  }

  const nameField = (
  <Input
    label="Nome de exibição"
    value={displayName}
    onChangeText={setDisplayName}
    placeholder="Nome que aparece na agenda"
    autoCapitalize="words"
    autoComplete="name"
    textContentType="name"
    error={nameError ?? undefined}
    reserveErrorLine
    leftIcon={({ size, color }) => (
      <MaterialSymbol name="person" size={size} color={color} />
    )}
  />
  );
  const emailField = (
  <Input
    label="E-mail"
    value={email}
    onChangeText={setEmail}
    placeholder="profissional@clinica.com.br"
    autoCapitalize="none"
    autoCorrect={false}
    keyboardType="email-address"
    autoComplete="email"
    textContentType="emailAddress"
    error={emailError ?? undefined}
    reserveErrorLine
    leftIcon={({ size, color }) => (
      <MaterialSymbol name="mail" size={size} color={color} />
    )}
  />
  );
  const roleField = (
    <View>
  <Text className="mb-1.5 mt-4 px-1 text-sm font-medium text-foreground">Papel</Text>
  <Select
    value={role}
    onValueChange={(value) => setRole(value as UserRole)}
  >
    <SelectTrigger accessibilityLabel="Papel" className="rounded-2xl">
      <SelectValue placeholder="Escolha o papel" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="profissional">Profissional</SelectItem>
      <SelectItem value="admin">Administração</SelectItem>
    </SelectContent>
  </Select>
    </View>
  );
  const passwordField = (
    <View>
  <Input
    label="Senha inicial"
    value={password}
    onChangeText={setPassword}
    placeholder="Combinada com a profissional"
    className="mt-4"
    secureTextEntry
    autoCapitalize="none"
    autoCorrect={false}
    autoComplete="new-password"
    textContentType="newPassword"
    error={passwordError ?? undefined}
    reserveErrorLine
    leftIcon={({ size, color }) => (
      <MaterialSymbol name="lock" size={size} color={color} />
    )}
  />
  <Text className="mt-2 text-xs leading-4 text-muted">
    Ela entra com o e-mail e esta senha, e troca em Configurações no
    primeiro acesso. A conta já nasce ativa e aparece na agenda e no
    chat.
  </Text>
    </View>
  );

  if (inModal) {
    return (
      <MorphingModal
        view={step}
        onClose={() => onClose?.()}
        onBack={stepIndex > 0 ? () => goStep(STEP_ORDER[stepIndex - 1]) : undefined}
        bottomInset={insets.bottom}
        dragHandleOnly
        accessibilityLabel="Nova profissional"
      >
        <View>
          <MorphingModalHeader title="Nova profissional" />
          <Text className="-mt-2 mb-4 px-1 text-sm text-muted">
            Etapa {stepIndex + 1} de {STEP_ORDER.length} · {STEP_TITLES[step]}
          </Text>
          <ScrollView
            style={{
                maxHeight: Math.max(
                  160,
                  Math.min(
                    Math.round(windowHeight * 0.62),
                    windowHeight - keyboardHeight - 280,
                  ),
                ),
              }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View className="gap-5">
              {step === "dados" ? (
                <FormSection title="Nome e e-mail">
                  {nameField}
                  {emailField}
                </FormSection>
              ) : step === "acesso" ? (
                <FormSection title="Papel e senha inicial">
                  {roleField}
                  {passwordField}
                </FormSection>
              ) : (
                <>
                  <FormSection title="Resumo">
                    <Text className="text-base font-semibold text-foreground">
                      {displayName.trim() || "Nova profissional"}
                    </Text>
                    <Text className="mt-2 text-sm leading-5 text-muted">
                      {email.trim().toLowerCase()}
                      {"\n"}
                      {roleLabel(role)} · entra com a senha inicial e troca em
                      Configurações no primeiro acesso.
                    </Text>
                  </FormSection>
                  <FormError message={formError} />
                  <SlideButton
                    label="Deslize para cadastrar"
                    onSlideComplete={() => void onSave()}
                  />
                </>
              )}
            </View>
          </ScrollView>
          {step !== "resumo" ? (
            <View className="mt-4 gap-2">
              {stepProblem ? (
                <Text accessibilityRole="alert" className="px-1 text-sm leading-5 text-muted">
                  {stepProblem}
                </Text>
              ) : null}
              <Button
                size="lg"
                className="w-full"
                disabled={Boolean(stepProblem) || saving}
                onPress={() => {
                  if (step === "dados") {
                    setNameError(nameProblem());
                    setEmailError(emailProblem());
                  }
                  if (step === "acesso") setPasswordError(passwordProblem());
                  goStep(STEP_ORDER[stepIndex + 1]);
                }}
              >
                Continuar
              </Button>
              {stepIndex > 0 ? (
                <Button variant="outline" size="lg" className="w-full" disabled={saving} onPress={() => goStep(STEP_ORDER[stepIndex - 1])}>
                  Voltar
                </Button>
              ) : null}
            </View>
          ) : (
            <Button variant="outline" size="lg" className="mt-4 w-full" disabled={saving} onPress={() => goStep("acesso")}>
              Voltar
            </Button>
          )}
        </View>
      </MorphingModal>
    );
  }

  return (
    <Screen
      title="Nova profissional"
      onBack={saving ? undefined : () => router.back()}
    >
      <FormSection title="Dados do acesso">
        {nameField}
        {emailField}
        {roleField}
        {passwordField}
      </FormSection>

      {/* <InfoCard icon="lock">
        O cadastro passa pelo servidor do Supabase, que confere seu papel de
        administração antes de criar a conta. Nenhuma chave secreta fica no
        celular.
      </InfoCard> */}

      <FormError message={formError} />

      <Button
        size="lg"
        className="w-full"
        disabled={saving}
        onPress={() => void onSave()}
      >
        {saving ? "Cadastrando…" : "Cadastrar profissional"}
      </Button>
      <Button
        variant="ghost"
        size="lg"
        className="w-full"
        disabled={saving}
        onPress={() => router.back()}
      >
        Cancelar e voltar
      </Button>
    </Screen>
  );
}
