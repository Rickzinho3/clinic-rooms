import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useColorScheme } from "react-native";
import { Uniwind } from "uniwind";

import { BootScreen } from "../components/BootScreen";
import {
  colorsFor,
  primaryColors,
  type ColorScheme,
  type PrimaryColorId,
  type ThemeColors,
  type ThemePreference,
} from "./theme";

const STORAGE_KEY = "entre-salas:personalizacao:v1";

interface StoredPreference {
  preference: ThemePreference;
  primaryColor: PrimaryColorId;
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

function isPrimaryColorId(value: unknown): value is PrimaryColorId {
  return primaryColors.some((color) => color.id === value);
}

function cssVariables(colors: ThemeColors): Record<string, string> {
  return {
    "--color-background": colors.background,
    "--color-surface": colors.surface,
    "--color-surface-muted": colors.surfaceMuted,
    "--color-foreground": colors.foreground,
    "--color-muted": colors.muted,
    "--color-border": colors.border,
    "--color-border-strong": colors.borderStrong,
    "--color-primary": colors.primary,
    "--color-on-primary": colors.onPrimary,
    "--color-primary-soft": colors.primarySoft,
    "--color-accent": colors.accent,
    "--color-accent-strong": colors.accentStrong,
    "--color-on-accent": colors.onAccent,
    "--color-destructive": colors.destructive,
    "--color-success": colors.success,
    "--color-warning": colors.warning,
  };
}

/** Empurra a escolha para o Uniwind: tema + variáveis dos dois temas. */
function applyToUniwind(
  preference: ThemePreference,
  primaryColor: PrimaryColorId,
) {
  Uniwind.updateCSSVariables("light", cssVariables(colorsFor("light", primaryColor)));
  Uniwind.updateCSSVariables("dark", cssVariables(colorsFor("dark", primaryColor)));
  Uniwind.setTheme(preference);
}

export interface AppTheme {
  /** Tema resolvido agora (sistema já aplicado). */
  scheme: ColorScheme;
  colors: ThemeColors;
  preference: ThemePreference;
  primaryColor: PrimaryColorId;
  setPreference: (preference: ThemePreference) => void;
  setPrimaryColor: (primaryColor: PrimaryColorId) => void;
}

const AppThemeContext = createContext<AppTheme | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme() === "dark" ? "dark" : "light";
  const [stored, setStored] = useState<StoredPreference | null>(null);

  // Lê a preferência salva antes de mostrar o app: a BootScreen
  // (branca, logo preta) cobre esse instante e evita flash no tema
  // errado. Se o storage travar, abre no padrão mesmo assim.
  useEffect(() => {
    let cancelled = false;
    let settled = false;
    const settle = (initial: StoredPreference) => {
      if (cancelled || settled) return;
      settled = true;
      applyToUniwind(initial.preference, initial.primaryColor);
      setStored(initial);
    };
    const fallback = setTimeout(() => {
      settle({ preference: "system", primaryColor: "verde" });
    }, 1500);

    void (async () => {
      let initial: StoredPreference = {
        preference: "system",
        primaryColor: "verde",
      };
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<StoredPreference>;
          initial = {
            preference: isThemePreference(parsed.preference)
              ? parsed.preference
              : "system",
            primaryColor: isPrimaryColorId(parsed.primaryColor)
              ? parsed.primaryColor
              : "verde",
          };
        }
      } catch {
        // Storage ilegível: segue no padrão, sem travar a abertura.
      }
      settle(initial);
    })();

    return () => {
      cancelled = true;
      clearTimeout(fallback);
    };
  }, []);

  const persist = useCallback((next: StoredPreference) => {
    setStored(next);
    applyToUniwind(next.preference, next.primaryColor);
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {
      // Sem persistir, a escolha vale nesta sessão.
    });
  }, []);

  const setPreference = useCallback(
    (preference: ThemePreference) => {
      if (!stored || stored.preference === preference) return;
      persist({ ...stored, preference });
    },
    [persist, stored],
  );

  const setPrimaryColor = useCallback(
    (primaryColor: PrimaryColorId) => {
      if (!stored || stored.primaryColor === primaryColor) return;
      persist({ ...stored, primaryColor });
    },
    [persist, stored],
  );

  const value = useMemo<AppTheme | null>(() => {
    if (!stored) return null;
    const scheme =
      stored.preference === "system" ? systemScheme : stored.preference;
    return {
      scheme,
      colors: colorsFor(scheme, stored.primaryColor),
      preference: stored.preference,
      primaryColor: stored.primaryColor,
      setPreference,
      setPrimaryColor,
    };
  }, [stored, systemScheme, setPreference, setPrimaryColor]);

  if (!value) return <BootScreen />;

  return (
    <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>
  );
}

export function useAppTheme(): AppTheme {
  const theme = useContext(AppThemeContext);
  if (!theme) {
    throw new Error("useAppTheme precisa do AppThemeProvider no layout raiz.");
  }
  return theme;
}
