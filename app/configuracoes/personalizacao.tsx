import { useRouter } from "expo-router";
import { View } from "react-native";

import { GroupedRow, GroupedSection } from "../../src/components/grouped";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import {
  primaryColors,
  type ThemePreference,
} from "../../src/lib/theme";
import { useAppTheme } from "../../src/lib/theme-provider";

const themeOptions: {
  value: ThemePreference;
  label: string;
  icon: "light_mode" | "dark_mode" | "contrast";
}[] = [
  { value: "light", label: "Claro", icon: "light_mode" },
  { value: "dark", label: "Escuro", icon: "dark_mode" },
  { value: "system", label: "Sistema", icon: "contrast" },
];

/**
 * Configurações → Personalização (0.33.0): tema claro/escuro/sistema
 * e cor primária, aplicados na hora e guardados neste aparelho.
 * O verde é a cor da marca Superar e o padrão.
 */
export default function Personalizacao() {
  const router = useRouter();
  const { colors, preference, primaryColor, setPreference, setPrimaryColor } =
    useAppTheme();

  return (
    <Screen title="Personalização" onBack={() => router.back()}>
      <GroupedSection label="Tema">
        {themeOptions.map((option) => (
          <GroupedRow
            key={option.value}
            icon={option.icon}
            label={option.label}
            // @ts-ignore
            value={preference === option.value ? <MaterialSymbol name="check" color={colors.primary}/> : undefined}
            accessibilityLabel={`${option.label}${
              preference === option.value ? ", selecionado" : ""
            }`}
            onPress={() => setPreference(option.value)}
          />
        ))}
      </GroupedSection>

      <GroupedSection label="Cor primária">
        {primaryColors.map((option) => {
          const selected = primaryColor === option.id;
          return (
            <GroupedRow
              key={option.id}
              leading={
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: option.swatch,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {selected ? (
                    <MaterialSymbol name="check" size={18} color="#FFFFFF" />
                  ) : null}
                </View>
              }
              label={option.label}
              // @ts-ignore
              value={selected ? <MaterialSymbol name="check" color={colors.primary}/> : undefined}
              accessibilityLabel={`${option.label}${
                selected ? ", selecionada" : ""
              }`}
              onPress={() => setPrimaryColor(option.id)}
            />
          );
        })}
      </GroupedSection>

      {/* Amostra viva: botão e fundo suave na cor escolhida. */}
      {/* <View
        className="items-center rounded-[28px] border border-border px-5 py-6"
        style={{ backgroundColor: colors.primarySoft }}
      >
        <View
          className="rounded-full px-6 py-3"
          style={{ backgroundColor: colors.primary }}
        >
          <MaterialSymbol name="meeting_room" size={24} color={colors.onPrimary} />
        </View>
      </View> */}
    </Screen>
  );
}
