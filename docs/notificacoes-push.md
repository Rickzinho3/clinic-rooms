# Superar — notificações push (1.3.0)

Eventos que notificam (decisão do Henrique, 2026-12-15):

- troca de sala pedida, aceita ou recusada;
- reserva criada para outra profissional (série recorrente avisa uma vez);
- mensagem nova no chat, com campo para responder pela própria notificação;
- lembrete antes da sessão (padrão 30 minutos; cada uma escolhe 15/30/60
  em Configurações → Notificações);
- nova versão do app disponível, mesmo com o app fechado (1.19.0;
  preferência "Atualizações do app").

Preferências (geral + por tipo) ficam em Configurações → Notificações e
valem em todos os aparelhos da usuária.

## Como funciona

1. O app registra o token Expo do aparelho em `push_tokens` ao entrar.
2. Avisos nascem em `notifications` (triggers/RPCs existentes + trigger
   novo de reserva para outra + pg_cron do lembrete a cada 5 minutos).
3. Database Webhooks chamam a Edge Function `enviar-push` no INSERT de
   `notifications` e de `chat_messages`; ela confere as preferências e
   envia pela API da Expo, que entrega via FCM no Android.
4. Tocar na notificação abre a tela certa; responder no chat envia a
   mensagem com a sessão da usuária (RLS do chat valendo).
5. Nova versão (1.19.0): o pg_cron chama a mesma função a cada 15 min
   com `{"type":"app_update_check"}`; ela confere a release mais recente
   no GitHub e avisa quem está numa versão anterior (a versão de cada
   aparelho fica em `push_tokens.app_version`), uma vez por aparelho e
   versão, com throttle de 10 min entre checagens.

Limites honestos: push remoto não funciona no Expo Go no Android; só no
APK instalado. Responder pela notificação acorda o app em segundo plano;
se o Android matar o processo ou a sessão expirar, a resposta pode não
sair. Sem os passos abaixo, nada quebra — os avisos seguem dentro do app.

## Passos só do Henrique (uma vez)

1. **Migration**: no Supabase (projeto `entre-salas`) → SQL Editor, cole e
   rode `supabase/migrations/20261215193000_push_notificacoes.sql`.
2. **Firebase**: console.firebase.google.com → criar projeto (ex.:
   `superar`) → adicionar app Android com o pacote `br.com.entresalas.app`
   → baixar o `google-services.json` e colocar na raiz do repo
   (o `app.json` já aponta para ele). Esse arquivo é público de cliente,
   pode commitar.
3. **Chave FCM V1 no Expo**: Firebase → Configurações do projeto → Contas
   de serviço → gerar nova chave privada (JSON). Depois, no Expo:
   `eas credentials` → Android → Google Service Account → Manage your
   Google Service Account Key for Push Notifications (FCM V1) → subir o
   JSON. A chave nunca vai no chat nem no repo. Se o projeto ainda não
   tiver EAS, rode `eas init` antes (cria o `extra.eas.projectId` no
   `app.json` — sem ele o app não pega token).
4. **Edge Function**: Supabase → Edge Functions → Deploy a new function →
   Via Editor → nome exatamente `enviar-push`, cole
   `supabase/functions/enviar-push/index.ts`, **desligue o Verify JWT**
   (quem chama é o webhook do banco) e faça deploy. Em Edge Functions →
   Secrets, crie `PUSH_WEBHOOK_SECRET` com um valor longo e aleatório
   inventado por você.
5. **Webhooks**: Supabase → Database → Webhooks → criar dois, os dois
   apontando para a URL da função `enviar-push`, método POST, com o
   cabeçalho `x-push-secret` igual ao segredo do passo 4:
   - tabela `notifications`, evento INSERT;
   - tabela `chat_messages`, evento INSERT.
6. **Dependência e build**: `npm install` (entra `expo-notifications` e o
   lockfile se atualiza — commite o `package-lock.json`), depois build
   production nova e release. Só o APK novo recebe push; quem está na
   versão antiga atualiza pelo próprio app.

## Teste depois da build

Com duas contas em aparelhos (ou um aparelho + outra conta): pedir uma
troca, criar reserva para a outra, mandar mensagem no chat com o app
fechado e responder pela notificação, e criar uma reserva começando em
~35 minutos para ver o lembrete dos 30.

## Atualização do app (1.19.0) — passos uma vez

1. Rodar `supabase/migrations/20261217193000_push_atualizacao_app.sql`
   no SQL Editor (preferência, versão do aparelho, dedupe e o cron).
2. Reimplantar a Edge Function `enviar-push` com o código novo
   (Verify JWT continua desligado).
3. Build nova: só ela registra a versão do aparelho e mostra a
   preferência. Quem está em versão anterior recebe o aviso mesmo
   assim (sem versão registrada, o servidor avisa).
