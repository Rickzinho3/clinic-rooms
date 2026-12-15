import { useColorScheme } from "react-native";
import Svg, { Path } from "react-native-svg";

import { LOGO_BOLD_PATH, LOGO_LIGHT_PATH } from "./logo-paths";

type LogoProps = {
  size?: number;
  /**
   * "light" é a marca principal, em contorno. "bold" é a versão
   * preenchida, reservada para tamanhos pequenos/ícone, onde o
   * contorno perderia leitura.
   */
  variant?: "light" | "bold";
  /** Força a cor do desenho; sem isso, segue o tema (preto/branco). */
  color?: string;
};

/**
 * Marca atual do Entre Salas: cérebro vetorizado dos PNGs do Henrique
 * (`assets/logo-light.png` e `assets/logo-bold.png`). O desenho vai
 * direto sobre o fundo da tela, sem quadrado branco: preto no tema
 * claro e branco no escuro. A BootScreen força preto porque o fundo
 * dela é sempre branco.
 */
export function Logo({ size = 56, variant = "light", color }: LogoProps) {
  const scheme = useColorScheme();
  const fill = color ?? (scheme === "dark" ? "#ffffff" : "#0a0a0a");

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      accessibilityLabel="Entre Salas"
    >
      <Path
        d={variant === "bold" ? LOGO_BOLD_PATH : LOGO_LIGHT_PATH}
        fill={fill}
        fillRule="evenodd"
      />
    </Svg>
  );
}
