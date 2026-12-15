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
- Marca atual: cérebro em `assets/logo-light.png`/`logo-bold.png`,
  vetorizado em `assets/logo-light.svg`/`logo-bold.svg` e desenhado pelo
  componente `Logo`. PNGs derivados de ícone podem ser gerados por
  `scripts/gerar-icones.mjs`; nunca commitar keystore.
- Configurações: módulos atuais e novos NÃO levam descrição/subtítulo
  na linha (regra do Henrique); só ícone, nome, valor quando houver e
  chevron. Não reintroduzir descrições removidas por ele.
- Chave publishable do Supabase é pública (RLS protege); a chave secreta
  (service_role) nunca entra no app, no repo ou no chat.
- Workflow de APK vive em `docs/github-actions/build-apk.yaml` e é copiado
  para `.github/workflows/` pelo Henrique (snapshot não grava lá).
- Antes de entregar: `npm run typecheck`, `npm run lint`, `npx expo-doctor`.
- Suba a versão (app.json + package.json + src/lib/config.ts) a cada entrega.
