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
  /** Cor do desenho; quem chama passa a do tema. Sem isso, preto. */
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
  const fill = color ?? "#0a0a0a";

  return (
    <Svg
      width={size}
      height={size}
      // O desenho passa um pouco dos 512 (chega a ~521 e a -4): sem
      // essa folga no viewBox as bordas da logo ficam cortadas.
      viewBox="-16 -16 544 544"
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
