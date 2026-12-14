import { ActivityIndicator, Text, useColorScheme, View } from "react-native";

import { APP_NAME, APP_TAGLINE } from "../lib/config";
import { palette } from "../lib/theme";
import { Logo } from "./Logo";

/**
 * Tela de carregamento inicial: logo + spinner sobre o fundo da identidade
 * (areia no claro, #101613 no escuro) — nunca verde integral.
 *
 * Usa estilos inline e o ActivityIndicator nativo de propósito: é a primeira
 * tela do app e não pode depender de Uniwind nem de animação em JS para
 * aparecer. Se algo falhar no caminho inicial, esta tela (e não a splash
 * verde) é o que fica visível.
 */
export function BootScreen() {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.background,
        paddingHorizontal: 24,
      }}
    >
      <Logo size={84} />
      <Text
        style={{
          marginTop: 20,
          fontSize: 28,
          fontWeight: "700",
          color: colors.foreground,
        }}
      >
        {APP_NAME}
      </Text>
      <Text style={{ marginTop: 4, fontSize: 14, color: colors.muted }}>
        {APP_TAGLINE}
      </Text>
      <ActivityIndicator
        size="large"
        color={colors.primary}
        style={{ marginTop: 32 }}
        accessibilityLabel="Carregando"
      />
      {/* Texto estático: aparece mesmo se nenhuma animação rodar. */}
      <Text style={{ marginTop: 16, fontSize: 14, color: colors.muted }}>
        Carregando…
      </Text>
    </View>
  );
}
