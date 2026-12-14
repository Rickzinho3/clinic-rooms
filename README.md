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

**Fases 1 e 2 do MVP — fundação.** O que já existe:

- ✅ App Expo (Android/iOS, Expo Go) com identidade própria, tema
  claro/escuro seguindo o sistema e ícones Material Symbols Rounded.
- ✅ Login real por e-mail/senha (Supabase Auth), recuperação de senha,
  gate de sessão e abas Início / Agenda / Salas / Trocas / Perfil.
- ✅ Componentes BeUI Native instalados: switch, wheel-picker, select,
  slide-button, input, checkbox, menu, button, card, bottom-sheet, loader
  (variante spinner) e toast.
- ✅ Backend desenhado em `supabase/migrations/`: tabelas, Row Level
  Security, trava anti-conflito **no banco** (exclusion constraint),
  compatibilidade sala×modalidade validada no servidor, RPC transacional de
  troca, série recorrente, seed das 4 modalidades e Realtime.
- ⏳ A migration ainda precisa ser aplicada no projeto Supabase e as
  contas convidadas — passo a passo em [docs/backend.md](docs/backend.md).
- ⏳ Agenda/reservas (fase 3), recorrências na interface (fase 4), trocas
  (fase 5) e administração (fase 6) ainda não estão na interface; as telas
  mostram estados vazios indicando a fase seguinte. Nada é fingido.

Versão atual: **0.1.0**.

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
| Supabase Realtime | Agenda atualizada em tempo real (fases seguintes) |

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
src/lib/              config, cliente Supabase, auth, tema, tipos do domínio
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
2. **Backend** — Supabase: schema, auth, RLS, dados iniciais. ✅ (arquivos;
   aplicar no projeto — ver docs/backend.md)
3. **Agenda** — dashboard, calendário, filtros, disponibilidade.
4. **Reservas** — criar/editar/cancelar, conflitos, recorrências.
5. **Trocas** — solicitação, aprovação, operação transacional.
6. **Administração** — profissionais, salas, modalidades, bloqueios.
7. **Validação** — múltiplas contas, permissões, concorrência, uso real.

## Documentos

- [Identidade](docs/identidade.md) — nome, marca, paleta, ícones.
- [Backend](docs/backend.md) — aplicar a migration, convites, salas,
  segurança e testes do anti-conflito.
