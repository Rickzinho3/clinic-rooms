/**
 * Tema do Entre Salas (0.33.0): branco + verde da marca Superar
 * Espaço Terapêutico, com personalização de claro/escuro/sistema e
 * cor primária. Este provider é a fonte única: alimenta os tokens
 * JS consumidos via useAppTheme() (theme-provider.tsx) e as variáveis CSS do Uniwind
 * (Uniwind.setTheme + updateCSSVariables), para nenhuma metade do
 * app ficar para trás. Os valores-base espelham src/styles/theme.css.
 */

export type ColorScheme = "light" | "dark";
export type ThemePreference = ColorScheme | "system";
export type PrimaryColorId =
  | "verde"
  | "azul"
  | "roxo"
  | "laranja"
  | "rosa"
  | "ciano";

interface PrimaryVariant {
  primary: string;
  onPrimary: string;
  primarySoft: string;
}

export interface PrimaryColorOption {
  id: PrimaryColorId;
  label: string;
  /** Bolinha mostrada na Personalização. */
  swatch: string;
  light: PrimaryVariant;
  dark: PrimaryVariant;
}

/**
 * Verde padrão amostrado do cartão Superar: o verde-azulado da foto
 * fica em torno de #31917B; a primária usa #2B7F6B, um passo mais
 * fundo do mesmo tom para texto branco e links passarem contraste AA
 * sobre branco. As alternativas seguem a mesma regra nos dois temas.
 */
export const primaryColors: readonly PrimaryColorOption[] = [
  {
    id: "verde",
    label: "Verde",
    swatch: "#2B7F6B",
    light: { primary: "#2B7F6B", onPrimary: "#FFFFFF", primarySoft: "#DDF1E9" },
    dark: { primary: "#63C7A8", onPrimary: "#06231B", primarySoft: "#173A30" },
  },
  {
    id: "azul",
    label: "Azul",
    swatch: "#2563EB",
    light: { primary: "#2563EB", onPrimary: "#FFFFFF", primarySoft: "#DBEAFE" },
    dark: { primary: "#7FB0FF", onPrimary: "#071A3D", primarySoft: "#172E52" },
  },
  {
    id: "roxo",
    label: "Roxo",
    swatch: "#7C3AED",
    light: { primary: "#7C3AED", onPrimary: "#FFFFFF", primarySoft: "#EDE9FE" },
    dark: { primary: "#B79CFF", onPrimary: "#21104D", primarySoft: "#2D2052" },
  },
  {
    id: "laranja",
    label: "Laranja",
    swatch: "#C2410C",
    light: { primary: "#C2410C", onPrimary: "#FFFFFF", primarySoft: "#FFEDD5" },
    dark: { primary: "#FFB37A", onPrimary: "#3A1704", primarySoft: "#402512" },
  },
  {
    id: "rosa",
    label: "Rosa",
    swatch: "#BE185D",
    light: { primary: "#BE185D", onPrimary: "#FFFFFF", primarySoft: "#FCE7F3" },
    dark: { primary: "#FF8FBE", onPrimary: "#3D0A21", primarySoft: "#3D1C2C" },
  },
  {
    id: "ciano",
    label: "Ciano",
    swatch: "#0E7490",
    light: { primary: "#0E7490", onPrimary: "#FFFFFF", primarySoft: "#CFFAFE" },
    dark: { primary: "#67D7EE", onPrimary: "#042B36", primarySoft: "#12333D" },
  },
] as const;

const basePalette = {
  light: {
    background: "#FFFFFF",
    surface: "#FFFFFF",
    surfaceMuted: "#EDF5F1",
    foreground: "#17251F",
    muted: "#52665D",
    border: "rgba(23,37,31,0.10)",
    borderStrong: "rgba(23,37,31,0.22)",
    // Acento menta da marca: destaque semântico (agora, ocupado),
    // fixo mesmo quando a primária muda na Personalização.
    accent: "#7AC7AD",
    accentStrong: "#24765F",
    onAccent: "#0B2A20",
    destructive: "#B3261E",
    success: "#2B7F6B",
    warning: "#9A6206",
  },
  dark: {
    background: "#0B1713",
    surface: "#13211C",
    surfaceMuted: "#1B2C25",
    foreground: "#EEF6F2",
    muted: "#A9BDB3",
    border: "rgba(238,246,242,0.10)",
    borderStrong: "rgba(238,246,242,0.24)",
    accent: "#8ED8BE",
    accentStrong: "#A9E8D2",
    onAccent: "#0B2A20",
    destructive: "#F28B82",
    success: "#63C7A8",
    warning: "#F2C14E",
  },
} as const;

export type ThemeColors = (typeof basePalette)[ColorScheme] & PrimaryVariant;

export function colorsFor(scheme: ColorScheme, primaryId: PrimaryColorId): ThemeColors {
  const option =
    primaryColors.find((color) => color.id === primaryId) ?? primaryColors[0];
  return { ...basePalette[scheme], ...option[scheme] };
}

/** Paleta padrão (verde Superar), para quem só precisa do valor-base. */
export const palette: Record<ColorScheme, ThemeColors> = {
  light: colorsFor("light", "verde"),
  dark: colorsFor("dark", "verde"),
};

