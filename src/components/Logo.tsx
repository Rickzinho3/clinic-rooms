import Svg, { Path, Rect } from "react-native-svg";

import { palette } from "../lib/theme";

/**
 * Marca "Entre Salas": dois arcos/portas sobrepostos — a passagem entre
 * salas — com a haste comum formando um "E" sutil. Ver assets/logo.svg
 * (mesmo desenho, para gerar PNG fora do repo) e docs/identidade.md.
 */
export function Logo({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96" accessibilityLabel="Entre Salas">
      <Rect width="96" height="96" rx="24" fill={palette.light.primary} />
      {/* Porta de trás (terracota) */}
      <Path
        d="M52 78 V38 a14 14 0 0 1 28 0 V78 h-9 V38 a5 5 0 0 0 -10 0 V78 Z"
        fill={palette.light.accent}
      />
      {/* Porta da frente (areia) */}
      <Path
        d="M18 78 V34 a14 14 0 0 1 28 0 V78 h-9 V34 a5 5 0 0 0 -10 0 V78 Z"
        fill={palette.light.background}
      />
      {/* Travessões do "E" sutil na haste comum */}
      <Rect x="18" y="48" width="19" height="6" rx="3" fill={palette.light.background} />
      <Rect x="18" y="60" width="15" height="6" rx="3" fill={palette.light.background} />
    </Svg>
  );
}
