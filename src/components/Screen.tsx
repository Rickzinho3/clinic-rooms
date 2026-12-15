import type { ReactNode } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  useColorScheme,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { palette } from "../lib/theme";
import { MaterialSymbol } from "./MaterialSymbol";
import { Divider } from "./divider/Divider";

/**
 * Moldura comum de toda tela (padrão do Henrique): espaçamento superior
 * generoso, título grande centralizado e subtítulo curto centralizado.
 * O botão de voltar das telas internas flutua à esquerda sem tirar o
 * título do centro. O respiro inferior é grande o bastante para a
 * barra inferior flutuante (+ FAB) nunca cobrir o fim do conteúdo.
 */
export function Screen({
  title,
  subtitle,
  refreshing,
  onRefresh,
  onBack,
  topRightAction,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Pull-to-refresh (opcional): passe junto com `onRefresh`. */
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Botão de voltar (opcional), para telas fora das abas. */
  onBack?: () => void;
  /** Ação flutuante no canto superior direito (ex.: avisos na Home). */
  topRightAction?: ReactNode;
  children: ReactNode;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const insets = useSafeAreaInsets();
  // Dock flutuante: 64 de altura + distância da borda (safe area ou 12).
  // O respiro final soma isso a uma margem generosa para o último item
  // rolar até ficar bem acima da dock. O espaçamento superior vai como
  // padding (pt-[116px]), nunca margem: margem no contentContainer não
  // entra na área rolável e come o fim da rolagem (bug da 0.8.2).
  const bottomPadding = 32 + Math.max(insets.bottom, 12) + 56;
  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <ScrollView
        contentContainerClassName="px-5 pt-[116px]"
        contentContainerStyle={{ paddingBottom: bottomPadding }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={Boolean(refreshing)}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          ) : undefined
        }
      >
        <View className="relative my-10">
          {topRightAction ? (
            <View className="absolute right-0 top-[-100] z-10">
              {topRightAction}
            </View>
          ) : null}
          <Text
            className={`text-center text-[48px] font-bold text-foreground ${
              onBack || topRightAction ? "px-12" : ""
            }`}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            >
            {title}
          </Text>
          {subtitle ? (
            <Text className="mx-auto mt-1 max-w-[320px] text-center text-sm leading-5 text-muted">
              {subtitle}
            </Text>
          ) : null}
        </View>
        <View>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Voltar"
              onPress={onBack}
              className="flex-row w-26 gap-1 px-2 h-11 items-center rounded-full border border-border bg-surface active:opacity-70"
            >
              <MaterialSymbol
                name="chevron_left"
                size={30}
                color={colors.foreground}
              />
              <Text className="text-foreground">Voltar</Text>
            </Pressable>
          ) : null}
        </View>
        <View className="mt-7 gap-5">{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}
