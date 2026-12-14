import type { ReactNode } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { palette } from "../lib/theme";
import { MaterialSymbol } from "./MaterialSymbol";

/** Moldura comum das abas: título, subtítulo e rolagem com respiro. */
export function Screen({
  title,
  subtitle,
  refreshing,
  onRefresh,
  onBack,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Pull-to-refresh (opcional): passe junto com `onRefresh`. */
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Botão de voltar (opcional), para telas fora das abas — ex.: administração. */
  onBack?: () => void;
  children: ReactNode;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <ScrollView
        contentContainerClassName="px-5 pb-10 pt-4 mt-25"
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
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            onPress={onBack}
            className="mb-2 h-10 w-10 items-center justify-center rounded-full bg-surface active:opacity-70"
          >
            <MaterialSymbol
              name="arrow_back"
              size={22}
              color={colors.foreground}
            />
          </Pressable>
        ) : null}
        <Text
          className="text-[48px] mx-auto font-bold text-foreground"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.65}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text className="mt-1 mx-auto text-center text-sm text-muted">{subtitle}</Text>
        ) : null}
        <View className="mt-6 mb-20 gap-4">{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}
