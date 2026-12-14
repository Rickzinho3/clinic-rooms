// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "supabase/functions/**"],
  },
  {
    // Código BeUI Native copiado para o repo pelo CLI (vendored).
    // As regras novas do React Compiler (immutability/refs/set-state-in-effect)
    // apontam padrões intencionais de animação/gesto do upstream; ficam
    // desligadas só nesses arquivos, não no código do app.
    files: [
      "src/components/bottom-sheet/**",
      "src/components/button/**",
      "src/components/card/**",
      "src/components/checkbox/**",
      "src/components/input/**",
      "src/components/loader/**",
      "src/components/menu/**",
      "src/components/message/**",
      "src/components/message-bubble/**",
      "src/components/morphing-modal/**",
      "src/components/prompt-input/**",
      "src/components/select/**",
      "src/components/slide-button/**",
      "src/components/switch/**",
      "src/components/toast/**",
      "src/components/wheel-picker/**",
      "src/primitives/**",
      "src/hooks/**",
    ],
    rules: {
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);
