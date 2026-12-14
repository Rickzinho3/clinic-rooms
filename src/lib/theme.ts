/**
 * Tokens da identidade "Entre Salas" para uso em JS (navegação, ícones,
 * status bar). Espelha src/styles/theme.css — mudou um, mude o outro.
 * Ver docs/identidade.md.
 */
export const palette = {
  light: {
    background: "#FAF6F0",
    surface: "#FFFDF9",
    surfaceMuted: "#F1E9DD",
    foreground: "#1C2A26",
    muted: "#54665F",
    border: "rgba(28,42,38,0.10)",
    primary: "#0E7C6B",
    onPrimary: "#FFFFFF",
    primarySoft: "#DCEFE9",
    accent: "#D96C4A",
    accentStrong: "#A8431F",
    destructive: "#B3261E",
  },
  dark: {
    background: "#101613",
    surface: "#1A211E",
    surfaceMuted: "#232C28",
    foreground: "#EEF3F0",
    muted: "#A7B8B1",
    border: "rgba(238,243,240,0.10)",
    primary: "#3EC6AE",
    onPrimary: "#05231C",
    primarySoft: "#17332C",
    accent: "#F08A63",
    accentStrong: "#F5A583",
    destructive: "#F28B82",
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];
