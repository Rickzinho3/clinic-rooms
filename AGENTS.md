# Entre Salas — notas para agentes

App Expo (SDK 58) + Expo Router + BeUI Native (Uniwind) + Supabase.
Leia README.md, docs/identidade.md e docs/backend.md antes de mexer.

- Rotas em `app/`; componentes BeUI em `src/components/` (código copiado
  pelo CLI `npx beui-native add <componente>` — conferir imports/tipos
  contra o código gerado antes de usar).
- Ícones só Material Symbols Rounded via `src/components/MaterialSymbol.tsx`
  (nome snake_case). Nada de lucide.
- Loader sempre na variante `spinner`.
- Nenhum dado de paciente em tela, tipo, tabela ou log. Nunca.
- Repo só com arquivos de texto: sem PNG/TTF/keystore commitados.
  Ícones PNG são gerados de `assets/logo.svg` por `scripts/gerar-icones.mjs`;
  a fonte dos ícones vem do pacote npm.
- Chave publishable do Supabase é pública (RLS protege); a chave secreta
  (service_role) nunca entra no app, no repo ou no chat.
- Workflow de APK vive em `docs/github-actions/build-apk.yaml` e é copiado
  para `.github/workflows/` pelo Henrique (snapshot não grava lá).
- Antes de entregar: `npm run typecheck`, `npm run lint`, `npx expo-doctor`.
- Suba a versão (app.json + package.json + src/lib/config.ts) a cada entrega.
