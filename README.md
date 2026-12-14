# Entre Salas

**A agenda das salas, sem conflito.**

Aplicativo mobile de agendamento e gerenciamento compartilhado de salas para
clínica: 1 administração + ~6 profissionais, ~4 salas, modalidades
convencional/individual, lúdico infantil, casal e grupo. Sessão padrão de
50 minutos com horário livre, recorrências semanal/quinzenal e trocas de sala
com aprovação.

**Privacidade por desenho:** o sistema não registra nome, telefone nem
qualquer dado de paciente. Uma reserva só conhece a profissional responsável,
a sala, a modalidade e o período.

## Estado atual (honesto)

**Fases 1 a 3 do MVP — fundação, backend e agenda (somente leitura).**
O que já existe:

- ✅ App Expo (Android/iOS, Expo Go) com identidade própria, tema
  claro/escuro seguindo o sistema e ícones Material Symbols Rounded.
- ✅ Login real por e-mail/senha (Supabase Auth), recuperação de senha,
  gate de sessão e abas Início / Agenda / Salas / Trocas / Perfil.
- ✅ Componentes BeUI Native instalados: switch, wheel-picker, select,
  slide-button, input, checkbox, menu, button, card, bottom-sheet, loader
  (variante spinner) e toast.
- ✅ Backend aplicado no projeto Supabase `entre-salas`: tabelas, Row Level
  Security, trava anti-conflito **no banco** (exclusion constraint),
  compatibilidade sala×modalidade validada no servidor, RPC transacional de
  troca, série recorrente, seed das 4 modalidades e Realtime. Cadastro
  público desligado e conta da administração já criada; as salas ainda
  serão cadastradas pela administração (a tabela começa vazia, de
  propósito).
- ✅ **Início**: salas livres/ocupadas/bloqueadas agora, próximas reservas
  de hoje e amanhã e atalhos para Agenda e Salas.
- ✅ **Agenda**: visão do dia (linha do tempo por sala com reservas,
  bloqueios e janelas livres) e da semana (resumo por dia), faixa dos 7
  dias, filtros combináveis por sala/modalidade/profissional e detalhe da
  reserva em folha inferior, somente leitura. Atualiza em tempo real
  (Realtime) e com puxar-para-atualizar.
- ✅ **Salas**: lista real com modalidades compatíveis, disponibilidade
  agora e detalhe do dia (reservas e bloqueios de hoje).
- ✅ **Perfil**: editar nome de exibição e trocar a senha.
- ⏳ Ainda não faz: criar/editar/cancelar reserva e recorrências na
  interface (fase 4), trocas (fase 5) e administração de salas,
  profissionais e bloqueios dentro do app (fase 6). A aba Trocas mostra
  estado vazio indicando a fase. Nada é fingido.

Convenções da agenda: a **semana começa na segunda-feira**; as janelas
livres são desenhadas entre **06:00 e 22:00 só para exibição** — o horário
é livre, sem expediente, e reservas fora dessa faixa aparecem normalmente.
Todos os horários são exibidos no fuso da clínica (`America/Sao_Paulo`),
independentemente do fuso do aparelho.

Versão atual: **0.2.1**.

## Stack

| Tecnologia | Papel |
|---|---|
| React Native + Expo SDK 58 | App Android/iOS, desenvolvimento no Expo Go |
| TypeScript | Tipagem |
| Expo Router | Navegação por arquivos (`app/`) |
| BeUI Native + Uniwind/Tailwind | Componentes e estilos |
| Material Symbols Rounded | Ícones (pacote npm, fonte não commitada) |
| Supabase Auth | Login individual, só por convite |
| Supabase PostgreSQL | Dados, RLS, anti-conflito, transações |
| Supabase Realtime | Agenda, início e salas atualizados em tempo real |

## Como rodar

Pré-requisitos: Node LTS e o app **Expo Go** no celular.

```bash
npm install
npx expo start
```

Escaneie o QR code com o Expo Go. **Não precisa de .env para começar:** o
app traz um fallback com a URL e a chave **publishable** do projeto Supabase
`entre-salas` (chave pública de cliente — a proteção real é o RLS no banco).
Para apontar para outro projeto, copie `.env.example` para `.env` e
preencha; as variáveis `EXPO_PUBLIC_SUPABASE_URL` /
`EXPO_PUBLIC_SUPABASE_ANON_KEY` têm prioridade sobre o fallback.

> ⚠️ A chave secreta (`service_role` / secret key) **nunca** entra no app,
> no repo ou em conversa. Ela ignora o RLS.

### Se o app abrir numa tela vazia/verde no Expo Go

1. **Atualize o Expo Go** na loja do celular. O projeto usa o **Expo SDK
   58**; um Expo Go de SDK anterior pode não abrir o app e ficar numa tela
   parada sem erro no terminal. Para conferir a versão/SDKs suportados:
   Expo Go → aba **Profile** (ou Settings) → versão do app.
2. Depois de `git pull`, rode **`npm install`** de novo (dependências novas
   não entram sozinhas) e suba com cache limpo: **`npx expo start -c`**.
3. Feche o projeto no Expo Go e reabra pelo QR code. O esperado é ver a
   tela de abertura (logo + "Carregando…") por instantes e depois o login.
   Se os ícones aparecerem como texto (ex.: `calendar_month`), a fonte de
   ícones não carregou — o app continua utilizável; avise para investigar.

Verificações:

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npx expo-doctor     # diagnóstico de dependências/config
```

## Build do APK (GitHub Actions, sem EAS)

O workflow está em
[`docs/github-actions/build-apk.yaml`](docs/github-actions/build-apk.yaml).
Para ativar, copie para `.github/workflows/build-apk.yaml` no repositório e
faça commit — depois é **Actions → Build APK → Run workflow**, escolhendo
`production` ou `dev`. O APK sai como artifact
`entre-salas-<versão>.apk`, só arm64-v8a, compilado com
`expo prebuild` + Gradle no runner (sem depender do expo.dev/EAS).

Nesta fase o APK usa **assinatura de debug**: instala para teste, mas não é
publicável em loja. Os 4 secrets `ANDROID_*` para assinatura própria estão
documentados no próprio workflow. iOS fica fora: sem EAS, exigiria runner
macOS + assinatura Apple.

## Estrutura de pastas

```
app/                  Rotas (Expo Router): login, recuperação, abas
src/components/       BeUI Native (copiado p/ o repo) + Logo, MaterialSymbol…
src/lib/              config, Supabase, auth, tema, tipos, datas, dados da agenda
src/hooks/            use-agenda-data (consulta + cache + Realtime)
src/styles/theme.css  Tokens da identidade (claro/escuro)
assets/logo.svg       Marca (PNGs são gerados localmente, não commitados)
supabase/migrations/  Schema, RLS, RPCs e seed das modalidades
docs/                 identidade.md, backend.md, github-actions/
scripts/              gerar-icones.mjs (SVG → PNG local)
```

## Regras de negócio (resumo)

- Uma sala não tem duas reservas ativas sobrepostas — garantido no banco,
  mesmo com acessos simultâneos. Encostar pode: 08:00–08:50 e 08:50–09:40.
- Horário livre: a profissional marca o horário no dia; 50 min é só o padrão.
- Só reserva em sala compatível com a modalidade (a administração define a
  compatibilidade; as salas são cadastradas manualmente por ela).
- Profissional edita/cancela só as próprias reservas; administração pode
  intervir em qualquer uma. Ver a agenda de todas não dá direito de mexer.
- Recorrência semanal/quinzenal: ocorrências individuais; conflito numa
  data é reportado, nunca ocupado em silêncio.
- Troca só vale após aprovação da outra profissional e nova validação;
  é transacional (as duas mudam ou nenhuma).
- Acesso só por convite, sem cadastro público. Fuso da clínica:
  `America/Sao_Paulo` (constante em `src/lib/config.ts`).

## Fases do MVP

1. **Fundação** — Expo, TypeScript, Expo Router, tema, BeUI. ✅
2. **Backend** — Supabase: schema, auth, RLS, dados iniciais. ✅ (aplicado
   no projeto; admin criada — ver docs/backend.md)
3. **Agenda** — dashboard, calendário, filtros, disponibilidade. ✅
   (somente leitura)
4. **Reservas** — criar/editar/cancelar, conflitos, recorrências.
5. **Trocas** — solicitação, aprovação, operação transacional.
6. **Administração** — profissionais, salas, modalidades, bloqueios.
7. **Validação** — múltiplas contas, permissões, concorrência, uso real.

## Documentos

- [Identidade](docs/identidade.md) — nome, marca, paleta, ícones.
- [Backend](docs/backend.md) — aplicar a migration, convites, salas,
  segurança e testes do anti-conflito.
