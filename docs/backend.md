# Entre Salas — backend (Supabase)

Fase 2 do app: banco de dados, segurança (RLS), regras anti-conflito e funções
transacionais (RPCs). O app mobile (Expo) conversa direto com o Supabase
usando a chave pública (`anon key`); quem protege os dados é o banco, não o
app.

**Regra de ouro:** não existe nenhum dado de paciente neste banco — nem nome,
nem prontuário, nem observação. Uma reserva guarda só sala, modalidade,
profissional e horário. Não crie campos de paciente em fases futuras sem
revisar esta decisão.

Fuso de referência: **America/Sao_Paulo**. Horários de reserva são
`timestamptz`; o app exibe no fuso local.

## O que a migration cria

Arquivo: `supabase/migrations/20261213230000_fundacao.sql`

| Tabela | Para quê |
|---|---|
| `profiles` | Um perfil por conta do Auth: nome, e-mail, papel (`desenvolvedor`/`admin`/`profissional`), status (`ativo`/`inativo`) |
| `room_types` | Modalidades: Convencional, Lúdico infantil, Casal, Grupo (já semeadas) |
| `rooms` | Salas físicas — **sem seed**, a admin cria as dela |
| `room_type_compatibility` | Quais modalidades cada sala aceita |
| `booking_series` | Série recorrente semanal/quinzenal (definição) |
| `bookings` | Reservas concretas (avulsas ou ocorrências de série) |
| `room_blocks` | Bloqueios de sala (manutenção, feriado etc.), só a admin cria |
| `room_exchanges` | Pedidos de troca de sala entre profissionais |
| `notifications` | Avisos dentro do app (só o banco insere) |
| `activity_logs` | Auditoria de insert/update/delete (só a admin lê) |

Regras garantidas **no banco**, mesmo se o app tiver bug:

- **Anti-conflito:** duas reservas confirmadas na mesma sala não se sobrepõem
  (exclusion constraint com `btree_gist`, intervalo `[início, fim)`).
  Encostar é permitido: terminar 10:00 e começar 10:00 coexistem. Reserva
  cancelada libera o horário.
- **Reserva × bloqueio:** triggers dos dois lados impedem reserva sobre
  bloqueio e bloqueio sobre reserva, com trava por sala para não passar nada
  em criações simultâneas.
- **Compatibilidade:** reserva só entra se a sala aceitar a modalidade, e se
  sala, modalidade e profissional estiverem ativos.
- **RLS em tudo:** profissionais ativos veem a agenda compartilhada, mas só
  criam/editam/cancelam as próprias reservas; salas, modalidades,
  compatibilidade, bloqueios e perfis (papel/status) são só da admin;
  notificações só o destinatário lê; auditoria só a admin lê; `anon` não
  acessa nada.
- **Troca de sala atômica** pela RPC `accept_room_exchange` (ver abaixo).
- **Realtime** ligado para `bookings`, `room_exchanges`, `notifications`,
  `rooms`, `room_blocks` e, no chat, `chat_messages` (mensagens/apagar)
  e `chat_participants` (leitura/tick azul, migration
  `20261214214500_chat_participants_realtime.sql`) — a RLS continua
  valendo para quem assina: só participantes da conversa recebem os
  eventos dela. O "digitando" do chat é Broadcast do Realtime por
  conversa (canal `chat-typing-<conversationId>`, payload só
  userId/nome/booleano, nada gravado); é canal público nomeado pelo
  UUID da conversa, não canal privado com autorização — quem tiver o
  UUID poderia ouvir/forjar um "digitando", sem acesso a mensagens.

## Como aplicar a migration

Escolha **um** caminho. Misturar os dois faz a CLI tentar reaplicar a
migration depois (o script é idempotente e aguenta, mas o histórico fica
confuso; nesse caso use `supabase migration repair`).

### Opção A — SQL Editor (mais simples)

1. Abra o projeto no [dashboard do Supabase](https://supabase.com/dashboard).
2. Menu lateral → **SQL Editor** → **New query**.
3. Cole o conteúdo inteiro de
   `supabase/migrations/20261213230000_fundacao.sql`.
4. Clique em **Run**. Deve terminar sem erro ("Success. No rows returned").
5. Confira em **Table Editor**: as 10 tabelas existem e `room_types` já tem
   as 4 modalidades. `rooms` começa vazia, de propósito.

### Opção B — CLI do Supabase

```bash
supabase login
supabase link --project-ref <ref-do-projeto>   # Settings → General → Reference ID
supabase db push                               # aplica supabase/migrations/*
```

## Fechar o cadastro público (obrigatório)

Ninguém deve conseguir criar conta sozinho — só entra quem a admin convidar.

1. Dashboard → **Authentication** → **Sign In / Providers** (em versões mais
   antigas: **Providers → Email**).
2. Desative **Allow new users to sign up** (em algumas versões fica em
   **Authentication → Settings**).
3. Mantenha **Confirm email** ativado, se estiver disponível.

Com isso, a tela de login do app só serve para quem já foi convidado.

## Cadastro de profissionais pelo app (0.18.0)

A admin cadastra pelo app: **Configurações → Administração →
Profissionais → Nova profissional** (nome, e-mail, papel e senha inicial).
Quem cria a conta é a Edge Function `criar-profissional`
(`supabase/functions/criar-profissional/index.ts`): ela valida o JWT de
quem chama, confere no banco que é administração **ativa** (admin ou desenvolvedor) e só então usa a chave
secreta — que só existe no servidor do Supabase, nunca no celular. A conta
nasce com e-mail confirmado e o trigger cria o perfil.

**Implantar a função (uma vez):**

1. Painel do projeto `entre-salas` → **Edge Functions** → **Deploy a new
   function** → **Via Editor**.
2. Nome exatamente `criar-profissional`; apague o código de exemplo e cole
   o conteúdo de `supabase/functions/criar-profissional/index.ts`.
3. **Deploy**. Não precisa configurar segredo nenhum: `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEYS` e `SUPABASE_SECRET_KEYS` (JSON com a chave
   `default`) já existem nas Edge Functions; a função lê essas primeiro e
   só cai para as legadas `SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY`
   em projeto antigo. Mantenha **Verify JWT** ligado (padrão).

Sem a função implantada, o app avisa esse passo e nada é criado. O cadastro
público continua desligado.

## Cache local do chat (0.27.0)

A lista de conversas e as mensagens recentes (últimas 200 por
conversa, no máximo 30 conversas) ficam guardadas no aparelho
(AsyncStorage, `src/lib/chat-cache.ts`), em chaves por conta
(`entre-salas:chat-cache:v1:<userId>:...`). Abrir o chat renderiza do
cache na hora e busca o servidor em segundo plano, fundindo sem
duplicar; sem rede, a leitura continua do cache com aviso discreto.
Só mensagem confirmada pelo servidor é gravada — bolha otimista
pendente/falha nunca entra, e foto guarda só o `attachment_path` (a
URL assinada é refeita ao exibir, porque expira). Limpar em
**Configurações → Armazenamento** apaga só a cópia local da conta
logada; sair da conta ou trocar de conta também limpa. Nada disso
toca o servidor nem a conversa das outras pessoas, e nenhum dado de
paciente existe no chat.

## Arquivos no chat (0.29.0)

Arquivo reusa `kind='texto'` + `attachment_path`, com metadados em
`file_name`/`file_mime_type`/`file_size` e o binário no bucket
privado `chat-arquivos` (10 MB). Caminho `<conversa>/<uid>/arquivo`
(nome original só como metadado); leitura exige mensagem viva de
participante, igual às fotos; URL assinada de 10 minutos para
baixar/abrir. Executáveis/scripts são barrados no app por extensão.
Cache local guarda só metadados. Aplicar:
`supabase/migrations/20261214231500_chat_arquivos.sql` no SQL Editor.

## Chat: perfil, menu e limpar conversa (0.30.0)

O nome do desenvolvedor aparece em gradiente índigo→rosé também no
chat. A conversa tem menu (ver perfil/participantes e **limpar
conversa só para mim**) e tocar no avatar — na lista de conversas ou
dentro da conversa — abre o perfil da pessoa em somente leitura,
sem expor e-mail.

Limpar é estilo WhatsApp: nenhuma mensagem é apagada — elas
continuam no servidor e visíveis para as outras participantes. O
que muda é o marco `chat_participants.cleared_at` (timestamptz) da
própria participante: o app esconde dela as mensagens até esse
instante. Como o marco mora no banco, ele persiste entre aparelhos.
A limpeza é pela RPC `clear_chat_conversation(p_conversation_id)`
(security definer): exige usuária ativa (`is_active_user()`) e
participação na conversa, grava `cleared_at = now()` e avança
`last_read_at` junto (`greatest(last_read_at, now())`, nunca volta),
devolvendo o marco. O grant de update de `chat_participants` passa
a ser só `(last_read_at, cleared_at)`; a policy
`chat_participants_update_own` (própria linha + usuária ativa)
continua a mesma, sem enfraquecer. Aplicar:
`supabase/migrations/20261215003000_chat_limpar_conversa.sql` no SQL
Editor, depois das migrations anteriores do chat; não rode
migrations antigas do chat depois dela. Push com o app fechado e
criptografia de ponta a ponta continuam futuros — nada disso é
prometido hoje.

## Cargo de desenvolvedor (0.22.0)

`profiles.role` aceita `desenvolvedor`, `admin` e `profissional`.
Desenvolvedor tem as mesmas permissões de administração: `is_admin()`
aceita admin **ou** desenvolvedor ativo, e nenhuma policy muda. A conta
`henriqueferreiraaf56@gmail.com` é a desenvolvedora (nome em gradiente
índigo → rosé na lista de profissionais, com "Desenvolvedor" no lugar da
contagem de reservas); a Bianca continua `admin`.

Para aplicar: rode `supabase/migrations/20261214220000_cargo_desenvolvedor.sql`
no SQL Editor (idempotente; promove a conta do Henrique e mostra a
conferência no fim) e **reimplante a Edge Function `criar-profissional`**
(colando o `index.ts` atualizado), para ela aceitar desenvolvedor ativo
cadastrando profissionais. Cadastro novo continua nascendo profissional ou
administração — desenvolvedor só por edição de perfil existente ou pela
migration. Papel e status do desenvolvedor só ele mesmo altera (seletores
desativados para os outros no app e trigger no banco, migration
`20261214230000_protecao_desenvolvedor.sql`, rodada depois da do cargo);
promover alguém a desenvolvedor também só um desenvolvedor ativo.

## Criar a conta da admin (painel)

A conta da admin inicial nasce neste painel:

1. Dashboard → **Authentication** → **Users** → **Add user** → **Create
   new user**.
2. E-mail da pessoa + senha inicial combinada com ela, com **Auto Confirm
   User** ligado.
3. A pessoa entra no app com essa senha e troca a senha no **Perfil** logo
   no primeiro acesso. Nome, papel e status a admin ajusta depois no app
   (Perfil → Administração → Profissionais).

> Convite por e-mail (**Invite user**) só vale quando existir a tela de
> definir senha pelo link (deep link) — ainda não construída. Até lá, o
> caminho é Add user com Auto Confirm, como acima. A conta da admin
> (`biancavianarodrigues10@gmail.com`) já foi criada assim.

**O que acontece no primeiro login:** ao criar a conta, um trigger no banco
cria o perfil automaticamente em `profiles`:

- nome de exibição vem dos metadados do convite (`display_name`/`full_name`)
  ou, se não houver, da parte do e-mail antes do `@` — a pessoa pode trocar
  depois pelo app (RPC `update_my_display_name`);
- a conta `henriqueferreiraaf56@gmail.com` nasce **desenvolvedor**, a
  `biancavianarodrigues10@gmail.com` nasce **admin** e todas as outras
  nascem **profissional**;
- todo mundo nasce **ativo**. Para desligar alguém sem apagar o histórico, a
  admin muda o status para `inativo` (a pessoa perde acesso à agenda, mas as
  reservas antigas continuam registradas; cancele as futuras dela se for o
  caso).

Se algum convite foi enviado **antes** de aplicar a migration, não tem
problema: o script cria os perfis que estiverem faltando, com a mesma regra.

## A admin cria as salas (no app, fase 6)

O caminho normal é o app: **Perfil → Administração → Salas → Nova sala**,
ligando as modalidades que cada sala atende (grava `rooms` +
`room_type_compatibility` com a RLS de admin). Modalidades, papéis/status
de profissionais e bloqueios também são gerenciados lá. Conta nova de
profissional nasce pelo app (seção acima, via Edge Function); o perfil
nasce automático pelo trigger.

O cadastro manual pelo Table Editor continua possível, como alternativa:

1. **Table Editor → `rooms` → Insert row** para cada sala: `name`
   (ex.: "Sala 1"), `description` e `capacity`/`color` se quiser.
   `is_active` fica `true`.
2. **Table Editor → `room_type_compatibility` → Insert row** para cada
   combinação sala × modalidade permitida. Exemplo: a sala lúdica recebe uma
   linha ligando o `id` dela ao `id` de "Lúdico infantil"; se ela também
   aceita atendimento convencional, outra linha com "Convencional", e assim
   por diante. Os `id`s você copia das tabelas `rooms` e `room_types`.
3. Sem linha de compatibilidade, a sala não aceita reserva nenhuma — é o
   comportamento seguro, não um erro.

Modalidades novas ou renomeadas também são editadas em `room_types` pelo
Table Editor (só a admin consegue pelo app/API; no dashboard, quem tem acesso
ao projeto consegue — trate o acesso ao dashboard como acesso total).

## Variáveis do app

O projeto Supabase **`entre-salas`** já existe (região South America —
São Paulo, `sa-east-1`, plano Free; ref `vmucpzevspztfbajfctl`).

O app roda **sem .env**: `src/lib/config.ts` traz um fallback com a URL do
projeto e a chave **publishable**. Isso é seguro por desenho — a chave
publishable/anon é pública de cliente, identifica o projeto e quem protege
os dados é a RLS. Assim, clonou o repo, `npm install`, `npx expo start` e o
app abre no Expo Go sem passo manual.

Para apontar para outro projeto (ex.: um ambiente de teste), copie
`.env.example` para `.env` — as variáveis têm prioridade sobre o fallback:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://<ref-do-projeto>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<publishable-ou-anon-key>
```

Onde pegar: dashboard → **Settings → API** (em versões novas, **API Keys**):
**Project URL** e a chave **publishable** (ou `anon` / public nas chaves
antigas). O `.env` local é gitignored e fica fora do repo.

### Segurança — o que nunca fazer

- **Nunca** colocar a chave `service_role` (ou *secret key*) no app, no
  repositório ou no chat. Ela ignora toda a RLS: quem tem essa chave tem o
  banco inteiro. Ela só vive em servidor que a gente controla — e este app
  não tem servidor próprio.
- A `anon key` no app é normal e esperada: sem login ela não lê nada
  (RLS + grants), e com login cada pessoa só faz o que as policies permitem.
- Senha do banco e acesso ao dashboard ficam só com quem administra o
  projeto. Não compartilhar por chat/e-mail.

## RPCs (funções que o app chama)

Todas exigem usuário logado com perfil ativo e validam quem está chamando.
No app: `supabase.rpc('nome', { parametros })`.

| Função | Quem pode | O que faz |
|---|---|---|
| `accept_room_exchange(p_exchange_id uuid) → void` | Destinatário do pedido ou admin | Troca o `room_id` das duas reservas atomicamente, marca o pedido como `aceita`, notifica os dois e registra auditoria. Exige as duas reservas confirmadas e **futuras**, compatibilidade cruzada sala×modalidade e nenhum conflito com terceiras reservas/bloqueios; se algo falhar, nada muda e o pedido continua `pendente` |
| `reject_room_exchange(p_exchange_id uuid) → void` | Destinatário ou admin | Marca `recusada`, notifica quem pediu |
| `cancel_room_exchange(p_exchange_id uuid) → void` | Solicitante ou admin | Marca `cancelada`, notifica o destinatário |
| `create_booking_series(p_room_id uuid, p_room_type_id uuid, p_frequency text, p_starts_on date, p_ends_on date, p_start_time time, p_end_time time, p_professional_id uuid default null) → jsonb` | Qualquer ativo (para si); admin pode criar para outro | Cria a série (`semanal` = 7 dias, `quinzenal` = 14) e gera as ocorrências em horário de America/Sao_Paulo. Conflito numa data **não** derruba a série: a data é pulada e reportada |
| `cancel_booking_series(p_series_id uuid, p_from date default null) → integer` | Dono da série ou admin | Cancela a série e as ocorrências confirmadas a partir de `p_from` (padrão: hoje); retorna quantas foram canceladas. Passado não muda |
| `update_my_display_name(p_display_name text) → void` | O próprio usuário | Troca o nome de exibição sem abrir `profiles` para edição direta |

Retorno de `create_booking_series`:

```json
{
  "series_id": "uuid-da-serie",
  "created": ["2027-01-04", "2027-01-18"],
  "conflicts": [{ "date": "2027-01-11", "reason": "Sala ocupada ou bloqueada neste horário." }],
  "created_count": 2,
  "conflict_count": 1
}
```

O app deve mostrar as datas em conflito para a pessoa resolver (outra sala,
outro horário ou reserva avulsa). Se **todas** as datas conflitam, a série é
criada mesmo assim, com zero ocorrências — o app deve avisar e oferecer
cancelar a série.

Pedido de troca é criado com insert direto em `room_exchanges` (a RLS exige
que quem pede seja dono da reserva de origem e que a reserva alvo seja de
outra pessoa, ambas confirmadas). Aceitar/recusar por update direto é
barrado pelo banco: só pelas RPCs.

## Como testar o anti-conflito

Pré-requisitos: migration aplicada, admin convidada e logada uma vez (para o
perfil existir), pelo menos uma sala criada e ligada a uma modalidade em
`room_type_compatibility`.

No **SQL Editor**, ajuste os nomes/e-mail e rode um bloco por vez:

```sql
-- 1) Reserva normal: 09:00–09:50. Deve funcionar.
insert into public.bookings
  (room_id, room_type_id, professional_id, starts_at, ends_at, created_by)
select r.id, t.id, p.id,
       '2027-01-04 09:00-03'::timestamptz,
       '2027-01-04 09:50-03'::timestamptz,
       p.id
from public.rooms r, public.room_types t, public.profiles p
where r.name = 'Sala 1' and t.name = 'Convencional'
  and p.email = 'biancavianarodrigues10@gmail.com';

-- 2) Sobreposta na mesma sala: 09:30–10:20. Deve FALHAR com
--    "conflicting key value violates exclusion constraint
--     bookings_room_no_overlap".
insert into public.bookings
  (room_id, room_type_id, professional_id, starts_at, ends_at, created_by)
select r.id, t.id, p.id,
       '2027-01-04 09:30-03'::timestamptz,
       '2027-01-04 10:20-03'::timestamptz,
       p.id
from public.rooms r, public.room_types t, public.profiles p
where r.name = 'Sala 1' and t.name = 'Convencional'
  and p.email = 'biancavianarodrigues10@gmail.com';

-- 3) Encostada: 09:50–10:40 (começa quando a primeira termina).
--    Deve funcionar.
insert into public.bookings
  (room_id, room_type_id, professional_id, starts_at, ends_at, created_by)
select r.id, t.id, p.id,
       '2027-01-04 09:50-03'::timestamptz,
       '2027-01-04 10:40-03'::timestamptz,
       p.id
from public.rooms r, public.room_types t, public.profiles p
where r.name = 'Sala 1' and t.name = 'Convencional'
  and p.email = 'biancavianarodrigues10@gmail.com';
```

Limpeza depois do teste (apaga só as reservas de teste dessa data):

```sql
delete from public.bookings
where starts_at >= '2027-01-04 00:00-03'::timestamptz
  and starts_at <  '2027-01-05 00:00-03'::timestamptz;
```

Outros testes rápidos que valem a pena:

- **Modalidade incompatível:** reservar "Casal" numa sala sem essa
  compatibilidade → erro "Esta sala não é compatível...".
- **Bloqueio:** criar um `room_blocks` sobre uma reserva confirmada → erro;
  criar reserva sobre um bloqueio → erro "A sala está bloqueada...".
- **RLS:** logado como profissional no app, tentar cancelar reserva de outra
  pessoa → o banco não deixa (0 linhas afetadas/erro de policy).
- **Troca:** dois profissionais com reservas futuras em salas diferentes,
  um pede a troca, o outro aceita pela RPC → as salas invertem e os dois
  recebem notificação.

## Limitações honestas desta fase

- **Proteção de última admin é da interface**: o app barra a admin se
  rebaixar/desativar e ficar sem administração ativa, mas a policy
  `profiles_update_admin` só exige ser admin ativa — chamada direta à API
  poderia furar a proteção (recuperação só pelo dashboard/SQL). Fechar de
  vez pede trigger/RPC de guarda numa migration futura.
- **Conta nova só pelo painel**: a administração do app (fase 6) gerencia
  salas, modalidades, bloqueios e papel/status de perfis existentes, mas
  criar a conta de uma profissional continua no dashboard (Authentication
  → Users), porque o app não pode carregar a chave secreta.
- **Notificações são só dentro do app** (`notifications` + Realtime). Push no
  celular é fase futura; com o app fechado, ninguém é avisado.
- **Sem lembretes automáticos** de reserva próxima, sem e-mail além dos do
  próprio Supabase Auth (convite/recuperação de senha).
- **Troca só de reservas futuras** e só entre duas reservas confirmadas.
  Troca em cadeia (três pessoas) não existe; a admin pode ajustar reservas
  manualmente se precisar.
- **Editar uma ocorrência não edita a série** (e vice-versa): a série é a
  definição inicial; ocorrências são reservas independentes ligadas por
  `series_id`. Mudar o horário fixo da série exige cancelar e recriar.
- **Profissional inativado mantém as reservas futuras** até alguém cancelar —
  o banco só impede reservas novas para ele.
- **`activity_logs` cresce sem poda automática.** Com ~7 pessoas é lento,
  mas um dia vale arquivar/apagar registros antigos (a admin pode apagar).
- **Horário livre sem grade:** o banco aceita qualquer duração e qualquer
  horário, inclusive de madrugada. A sessão padrão de 50 min e os horários
  sensatos são responsabilidade da interface.
- O script pressupõe o ambiente Supabase (schemas `auth`, publication
  `supabase_realtime`, papéis `anon`/`authenticated`); não roda num
  PostgreSQL puro sem esses pré-requisitos.
