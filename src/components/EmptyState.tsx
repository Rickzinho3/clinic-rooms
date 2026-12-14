import { Text, useColorScheme, View } from "react-native";

import { palette } from "../lib/theme";
import { MaterialSymbol, type MaterialSymbolName } from "./MaterialSymbol";

/** Estado vazio honesto das telas de fundação (fases 3+ trazem o conteúdo). */
export function EmptyState({
  icon,
  title,
  description,
  phase,
}: {
  icon: MaterialSymbolName;
  title: string;
  description: string;
  phase?: string;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  return (
    <View className="items-center rounded-3xl bg-surface px-6 py-10">
      <View
        className="mb-4 h-16 w-16 items-center justify-center rounded-full"
        style={{ backgroundColor: colors.primarySoft }}
      >
        <MaterialSymbol name={icon} size={32} color={colors.primary} />
      </View>
      <Text className="text-center text-lg font-semibold text-foreground">
        {title}
      </Text>
      <Text className="mt-2 text-center text-sm leading-5 text-muted">
        {description}
      </Text>
      {phase ? (
        <View className="mt-4 rounded-full bg-surface-muted px-3 py-1">
          <Text className="text-xs font-medium text-muted">{phase}</Text>
        </View>
      ) : null}
    </View>
  );
}
