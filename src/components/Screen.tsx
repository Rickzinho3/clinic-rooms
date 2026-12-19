import { useState, type ReactNode } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { useKeyboardHeight } from "../hooks/use-keyboard-height";
import { useAppTheme } from "../lib/theme-provider";
import { MaterialSymbol } from "./MaterialSymbol";
import { Divider } from "./divider/Divider";

/**
 * Moldura comum de toda tela (padrão do Henrique): espaçamento superior
 * generoso, título grande centralizado e subtítulo curto centralizado.
 * O botão de voltar das telas internas flutua à esquerda sem tirar o
 * título do centro. A folga inferior pra dock só entra nas telas das
 * abas (`dockClearance`): fora delas não há dock, e a folga virava
 * espaço vazio com rolagem à toa quando o conteúdo cabia (1.1.0).
 */
export function Screen({
  title,
  subtitle,
  refreshing,
  onRefresh,
  onBack,
  topLeftAction,
  topRightAction,
  dockClearance = false,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Pull-to-refresh (opcional): passe junto com `onRefresh`. */
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Botão de voltar (opcional), para telas fora das abas. */
  onBack?: () => void;
  /** Ação flutuante no canto superior esquerdo (ex.: perfil na Home). */
  topLeftAction?: ReactNode;
  /** Ação flutuante no canto superior direito (ex.: avisos na Home). */
  topRightAction?: ReactNode;
  /** true só nas telas das abas, onde a dock flutuante aparece. */
  dockClearance?: boolean;
  children: ReactNode;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  // Com dock: 64 de altura + distância da borda (safe area ou 12), somados
  // a uma margem generosa para o último item rolar até ficar bem acima
  // dela. Sem dock: só o respiro final comum. O espaçamento superior vai
  // como padding (pt-[116px]), nunca margem: margem no contentContainer
  // não entra na área rolável e come o fim da rolagem (bug da 0.8.2).
  const bottomPadding = dockClearance
    ? 32 + Math.max(insets.bottom, 12) + 56
    : 32 + insets.bottom;
  // Teclado (1.15.5): no app instalado (edge-to-edge) a janela não
  // encolhe com o teclado, então sem isto ele fica por cima dos
  // inputs dos formulários. A área rolável encolhe pela altura
  // reportada, descontando o quanto a janela já encolheu sozinha
  // (Expo Go/adjustResize), pra não contar duas vezes — mesma conta
  // do chat (1.11.9). Encolhimento pequeno é mudança de inset, não
  // resize: ignorar.
  const keyboardHeight = useKeyboardHeight();
  const [layoutHeight, setLayoutHeight] = useState(0);
  const [layoutBaseline, setLayoutBaseline] = useState(0);
  const shrink = Math.max(0, layoutBaseline - layoutHeight);
  const effectiveShrink =
    keyboardHeight > 0 && shrink >= keyboardHeight * 0.5 ? shrink : 0;
  const keyboardPadding = Math.max(0, keyboardHeight - effectiveShrink);
  return (
    <SafeAreaView
      className="flex-1 bg-background"
      edges={["top"]}
      style={{ paddingBottom: keyboardPadding }}
      onLayout={({ nativeEvent }) => {
        setLayoutHeight(nativeEvent.layout.height);
        if (keyboardHeight <= 0) {
          setLayoutBaseline(nativeEvent.layout.height);
        }
      }}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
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
          {topLeftAction ? (
            <View className="absolute left-0 top-[-100] z-10">
              {topLeftAction}
            </View>
          ) : null}
          {topRightAction ? (
            <View className="absolute right-0 top-[-100] z-10">
              {topRightAction}
            </View>
          ) : null}
          <Text
            className={`text-center text-[48px] font-bold text-foreground ${
              onBack || topLeftAction || topRightAction ? "px-12" : ""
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
