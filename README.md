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

**Fases 1 a 6 do MVP completas — fundação, backend, agenda, reservas,
trocas e administração. É o MVP funcional completo.**
(A fase 6 foi adiantada antes da 5 para a administração cadastrar as salas
no app e as reservas funcionarem de ponta a ponta; a fase 5 fechou o ciclo.)
O que já existe:

- ✅ App Expo (Android/iOS, Expo Go) com identidade própria, branco + verde da marca Superar,
  tema claro/escuro/sistema e cor primária personalizáveis e ícones Material Symbols Rounded.
- ✅ Login real por e-mail/senha (Supabase Auth), recuperação de senha,
  gate de sessão e abas Início / Agenda / Salas / Trocas / Configurações
  (barra inferior flutuante só com ícones + botão circular **+** de nova
  reserva; selo de avisos não lidos no ícone de Trocas).
- ✅ Componentes BeUI Native instalados: switch, wheel-picker, select,
  slide-button, input, checkbox, menu, button, card, bottom-sheet, loader
  (variante spinner) e toast.
- ✅ Backend aplicado no projeto Supabase `entre-salas`: tabelas, Row Level
  Security, trava anti-conflito **no banco** (exclusion constraint),
  compatibilidade sala×modalidade validada no servidor, RPC transacional de
  troca, série recorrente, seed das 4 modalidades e Realtime. Cadastro
  público desligado e conta da administração já criada; as salas são
  cadastradas pela administração no app (a tabela começa vazia, de
  propósito).
- ✅ **Início**: salas livres/ocupadas/bloqueadas agora, próximas reservas
  de hoje e amanhã, botão **Nova reserva** e atalhos para Agenda e Salas.
- ✅ **Agenda** (desenho da foto de referência, 0.10.0): modo **semana** por padrão e modo **mês**
  com calendário mensal (dia selecionado em círculo preto, pontinhos
  nas cores das salas) e lista "Reservas do dia"; tocar na data abre o
  modo **semana** — faixa da semana com dia selecionado em quadrado
  preto sublinhado e linha do tempo por horas com cards pastel na cor
  da sala. Filtros combináveis por sala/modalidade/profissional e
  janelas livres ficam atrás do chevron da seção; botão **+** cria
  reserva já no dia selecionado e tocar numa reserva abre o detalhe.
  Atualiza em tempo real (Realtime) e com puxar-para-atualizar.
- ✅ **Reservas (fase 4)**: criar, editar e cancelar pela interface.
  Formulário em tela cheia em passos — modalidade → só salas compatíveis →
  dia (faixa da semana) → horário em roda de 10 em 10 min (fim = início +
  50 min, ajustável) → resumo → deslizar para confirmar. A disponibilidade
  da sala no dia aparece antes de confirmar e conflito local avisa na hora;
  a validação final é do banco (anti-conflito, compatibilidade, bloqueio e
  RLS), com erro traduzido em pt-BR sem perder o preenchimento.
  Administração pode reservar/editar para outra profissional; profissional
  só mexe nas próprias. Recorrência opcional semanal/quinzenal com data de
  término: o resultado mostra quantas ocorrências entraram e lista as datas
  que ficaram de fora por conflito (zero criadas = aviso claro, com opção
  de cancelar a série vazia). Cancelar nunca apaga: status vira cancelada e
  o horário é liberado; em série, dá para cancelar só esta ocorrência, esta
  e as futuras ou encerrar a série inteira. Reservas passadas/em andamento
  são só consulta. Sem salas ativas cadastradas, o formulário mostra o
  estado vazio honesto (e, para a administração, o atalho de cadastro).
- ✅ **Salas** (cards elaborados, 0.11.0): cada sala num card com a cor
  dela, situação agora, modalidades, capacidade, reservas de hoje,
  próxima reserva e janelas livres; botões **Reservar** (já na sala) e
  **Detalhes de hoje**. Para a administração, botão **Gerenciar salas**.
- ✅ **Atualização no app** (0.35.0, mesmo sistema do Orbit, sem OTA): ao
  abrir, se a release mais recente do GitHub (`app-v<versão>`) for mais nova
  que a instalada, aparece o card para baixar agora ou depois; em
  **Configurações → Atualizações** dá para verificar e baixar depois. O
  download é do APK da release pública, com progresso, e a instalação abre
  no instalador do Android. A build production do GitHub Actions publica a
  release sozinha (tag `app-v<versão>`, asset `superar-app-<versão>.apk`,
  Latest); a build dev gera só o artifact.
- ✅ **Chat da equipe** (0.11.0): conversa da equipe + conversas diretas
  com cada profissional, em tempo real, com os componentes beUI Native
  `message`, `message-bubble` e `prompt-input`. Acesso pelo botão **+**
  da dock, que morfa para cima revelando os módulos do app (Nova reserva,
  Chat, abas e Administração para a admin). Estrutura preparada para o
  futuro pedido de troca pelo chat — ainda não implementado. **Requer a
  migrations** `supabase/migrations/20261214101500_chat.sql` e
  `supabase/migrations/20261214113000_chat_correcoes.sql` (nesta ordem)
  rodadas no SQL Editor do Supabase; sem elas, o chat mostra o aviso
  honesto. Auditoria 0.12.1: input fixo embaixo, troca de conversa sem
  corrida, histórico paginado e RLS fechada por coluna. Na 0.13.0:
  segurar numa mensagem abre o menu flutuante do beUI (copiar, citar
  e, nas próprias, deletar — vira "Mensagem apagada" para todas, ao
  vivo); arrastar a bolha também cita, a citação aparece acima do
  corpo e tocar nela rola até a original. **Requer também** a
  migration `supabase/migrations/20261214111500_chat_citacoes_apagar.sql`
  rodada depois das anteriores; não rode a migration antiga do chat
  sozinha depois dela. Na 0.13.1: envio com citação corrigido (o
  retorno do insert não pede mais o embed da citada), erro do chat
  mostrando o detalhe real, toast abaixo da barra de status
  (safe area) e a migration
  `supabase/migrations/20261214120000_chat_citacao_envio.sql` para
  rodar por último, reafirmando grant/policy da citação e recarregando
  o cache do PostgREST. Na 0.14.0: botão de enviar centrado na
  vertical do campo e botão **+** do input ativo com ações reais —
  foto da galeria, tirar foto (bucket privado `chat-fotos`, leitura
  só de participantes da conversa, apagar a mensagem apaga a foto)
  e minha próxima reserva. **Requer também** a migration
  `supabase/migrations/20261214123000_chat_fotos.sql` rodada por
  último; não rode migrations antigas do chat depois dela. Na
  0.15.0: "Minha próxima reserva" abre um card de confirmação
  (profissional, sala, modalidade, dia e horário) e, ao enviar,
  manda um card de agendamento no chat — criado só pela RPC
  `send_chat_booking_card`, que valida a reserva da própria
  remetente e monta os dados no banco; copiar, citar e apagar
  funcionam no card. **Requer também** a migration
  `supabase/migrations/20261214124500_chat_card_reserva.sql` rodada
  por último; não rode migrations antigas do chat depois dela.
  Na 0.15.1: card de reserva no chat vira a própria superfície
  (sem bolha por trás), corrigindo o fundo que terminava antes do
  conteúdo e a faixa sobrando embaixo.
  Na 0.24.0 o chat vira estilo WhatsApp: abre na lista de conversas
  (equipe + diretas, última mensagem, horário e bolha de não lidas —
  também no card do módulo Chat na dock), balões com ticks de leitura
  (azul quando todas as outras participantes leram), separadores de
  data, nome colorido no grupo e card de reserva com largura definida,
  sem quebrar o texto. Sem migration nova: não lidas e ticks saem do
  `last_read_at` que já existia. Notificação push com o app fechado
  continua futuro. Na 0.25.0 o chat ganha realtime completo: tick
  azul ao vivo quando a outra pessoa lê (**requer rodar**
  `supabase/migrations/20261214214500_chat_participants_realtime.sql`
  no SQL Editor; sem ela, os ticks seguem pela reconsulta espaçada),
  bolha de "digitando" com Loader dots subindo na conversa (Broadcast
  do Realtime, sem gravar no banco; na lista, "digitando..." em
  verde), entrada suave das mensagens novas e envio otimista — a
  bolha aparece na hora com relógio, o campo limpa imediatamente,
  várias mensagens seguidas são permitidas e falha vira "não
  enviada" com toque para tentar de novo, sem perder o texto. Push
  com o app fechado continua futuro. Na 0.27.0 o chat guarda
  mensagens localmente (cache por conta no aparelho, últimas 200 por
  conversa): lista e conversa abrem na hora do cache e o servidor
  funde em segundo plano, sem tela de carregando; sem rede, lê do
  aparelho com aviso discreto. Configurações → Armazenamento mostra
  quanto há guardado e limpa a cópia local (não apaga nada do
  servidor); sair da conta limpa junto. Entram também pílula de não
  lidas ao abrir, caudinha nos balões, fundo com padrão sutil próprio
  e transição de página lista ↔ conversa. Na 0.29.0 o botão +
  também envia **arquivos** (até 10 MB, sem executáveis/scripts;
  bucket privado `chat-arquivos`, leitura só de participantes,
  bolha com nome/tamanho, toque abre e segurar oferece Abrir/Baixar)
  — **requer rodar**
  `supabase/migrations/20261214231500_chat_arquivos.sql` no SQL
  Editor. Horário/ticks colados à direita da bolha, input acima do
  teclado e citar já abre o teclado entram junto. Conversa vazia
  mostra card "Conversa protegida" honesto: hoje só participantes
  veem as mensagens; criptografia de ponta a ponta é futuro.
  Na 0.30.0 o nome do desenvolvedor aparece em gradiente índigo→rosé
  também no chat, a conversa ganha menu (ver perfil/participantes e
  **limpar conversa só para mim**) e tocar no avatar — na lista ou
  dentro da conversa — abre o perfil da pessoa em somente leitura,
  sem expor e-mail. Limpar não apaga nada do servidor nem da tela
  das outras participantes: grava o marco `cleared_at` da própria
  participante (RPC `clear_chat_conversation`), que persiste entre
  aparelhos e marca a conversa como lida até ali — **requer rodar**
  `supabase/migrations/20261215003000_chat_limpar_conversa.sql` no
  SQL Editor, depois das anteriores; não rode migrations antigas do
  chat depois dela. Push com o app fechado e criptografia de ponta
  a ponta continuam futuros. Na 0.31.0 a marca vira o cérebro novo do
  Henrique: `logo-light` em contorno (vetorizada para SVG) na
  BootScreen, na splash nativa sobre branco e nas telas do app
  (preta no claro, branca no escuro), e `logo-bold` preenchida no
  ícone do app/ícone adaptativo sobre branco.
  Na 0.15.2: aba Trocas volta a mostrar o conteúdo — o banner de
  orientação vira coluna (texto em cima, botão Agenda embaixo), sem o
  painel verde enorme que empurrava Avisos/Recebidas/Enviadas/
  Histórico pra fora da tela. Na 0.16.0: os Avisos saem da aba
  Trocas e moram na Home, atrás do botão do canto superior direito
  (selo de não lidos no botão e no ícone de Início da dock), com o
  mesmo conteúdo, ações e Realtime; na Agenda, só o calendário e a
  visualização das reservas deslizam ao passar/voltar semana/mês ou
  trocar a view — título da data e botões ficam parados.
  Na 0.17.0 (commit do Henrique): nova logo black/white e ajuste dos
  botões da Agenda. Na 0.18.0: a nova logo entra no app
  (`assets/logo-black.svg` sobre fundo branco, claro e escuro; splash e
  ícone adaptativo com fundo branco) e a admin cadastra profissionais
  pelo app (Administração → Profissionais → Nova profissional), via Edge
  Function `criar-profissional` que valida a admin ativa no servidor —
  **requer implantar a função uma vez** (passo em `docs/backend.md`); a
  chave secreta nunca entra no celular. Na 0.19.0 (commits do
  Henrique): nova cara dos botões em tela cheia e logo da Nexus Connect
  no repo. Na 0.20.0: a logo volta a aparecer em Configurações →
  Sobre e a abertura fica igual à do Orbit — splash nativa e tela
  seguinte com a logo preta centralizada sobre fundo branco e, no
  rodapé da tela de abertura, "Powered by Nexus Connect" com a logo da
  Nexus (a splash nativa não tem rodapé: ela é logo + branco, e o
  rodapé entra na tela seguinte). A splash nativa usa
  `assets/splash-icon.png` (gerado de `assets/logo-black.svg` por
  `scripts/gerar-icones.mjs`); sem esse PNG no repo, o Expo Go abre
  normalmente e só a build nativa precisa dele. Na 0.20.1: o
  `assets/splash-icon.png` sai do `.gitignore` (a regra era da
  fundação, quando os PNGs eram só gerados localmente) para poder
  ser commitado, já que o `app.json` referencia ele e a build do
  GitHub Actions não gera os ícones. Na 0.20.2: o rodapé da tela de
  abertura fica em duas linhas centralizadas — "Powered by" sozinho e,
  abaixo, a logo da Nexus com "Nexus Connect".
- ✅ **Transições** (0.11.0): Agenda abre na **semana** e desliza na
  direção certa ao trocar mês↔semana e ao passar/voltar semanas/meses;
  páginas deslizam ao ir/voltar e abas trocam com transição, sempre com
  o fundo na cor do tema (sem flash branco).
- ✅ **Perfil completo** (0.12.0): tocar no card da usuária nas
  Configurações abre **Editar perfil** — foto de perfil (adicionar,
  trocar, remover; bucket privado `avatars` com URL assinada, foto
  aparece no card, na agenda, no chat e na administração, com iniciais
  de fallback), nome de exibição e e-mail/papel/status em somente
  leitura. O módulo "Nome de exibição" saiu. **Requer a migration**
  `supabase/migrations/20261214110000_perfil_foto.sql` rodada no SQL
  Editor do Supabase; sem ela, nome ainda salva e a foto avisa o caminho.
  Na Agenda semana, nova reserva é o botão circular no canto superior
  direito (único botão de adicionar da semana).
- ✅ **Configurações** (lapidação de design 0.8.0): card da usuária no
  topo e módulos agrupados, cada um com sua página — **Conta** (senha),
  **Administração** (só admin ativa: salas,
  modalidades, profissionais e bloqueios, direto nas páginas existentes)
  **Personalização** (tema e cor primária) e **Sobre** (versão e fuso da clínica). Sair da conta é linha
  destrutiva no fim. Nenhum módulo inventado: só o que o app tem. Toda
  tela segue o mesmo desenho — espaçamento superior, título grande e
  subtítulo curto centralizados, informação agrupada em cards com
  rótulo de seção.
- ✅ **Administração (fase 6, só admin ativa)** — entrada nas
  Configurações e na aba Salas; profissional não vê a entrada e a RLS barra qualquer escrita:
  - **Salas**: listar ativas/inativas, criar e editar (nome, descrição,
    capacidade, cor na agenda, ativa/inativa) e ligar as modalidades
    compatíveis em checkboxes. Sem modalidade ligada a sala não aparece
    para reserva (aviso na tela). Excluir só sala sem nenhuma reserva ou
    série no histórico; com histórico, o caminho é desativar (some da
    agenda, para de aceitar reservas e nada é cancelado sozinho).
  - **Modalidades**: as 4 semeadas e novas, criar/editar nome e descrição,
    ativar/desativar, excluir só sem uso (senão desativar).
  - **Profissionais**: listar perfis (nome, e-mail, papel, status), editar
    nome de exibição, papel (administração/profissional) e status
    (ativa/inativa), com proteções — ninguém se rebaixa nem se desativa, e
    nunca falta administração ativa. Inativar não cancela reservas futuras
    (a tela avisa quantas são). **Conta nova não nasce no app**: com o
    cadastro público desligado, criar acesso exige a chave secreta do
    servidor, que nunca entra no celular — a conta é criada no painel do
    Supabase (Authentication → Users → Add user, Auto Confirm) e o perfil
    nasce automático. Sem botão falso de convite.
  - **Bloqueios**: listar atuais/futuros por sala, criar (sala, período
    que pode atravessar dias, motivo) e remover. Bloqueio não atropela
    reserva confirmada — o banco barra e o erro volta traduzido. O
    bloqueio aparece na agenda de todas na hora.
- ✅ **Trocas e avisos (fase 5)**: pedir troca a partir do detalhe da
  própria reserva futura na Agenda (**Pedir troca de sala** — só a dona
  pede, nem a administração pede por outra pessoa; ela edita a reserva
  diretamente). A tela de pedir lista as reservas futuras de outras
  profissionais com busca, e desabilita com o motivo o que não dá para
  trocar: modalidade que não cabe na sala da outra (nos dois sentidos),
  mesma sala ou pedido pendente já existente entre o par. Mensagem
  opcional acompanha o pedido. Na aba **Trocas**: avisos (não lidos
  destacados, tocar marca como lido, selo na aba com a contagem),
  recebidas, enviadas, pedidos de outras profissionais (só a
  administração vê e pode decidir por elas) e histórico. Aceitar troca
  as salas na hora, de forma transacional no banco — horários e
  modalidades não mudam; recusar/cancelar mantém tudo. Pedido pendente
  vencido (reserva cancelada ou que já passou) ou incompatível agora
  aparece com o aviso e o aceitar desabilitado, mas dá para
  recusar/cancelar para limpar. Tudo atualiza em tempo real (Realtime).
  Avisos são só dentro do app — sem push por enquanto.
- ⏳ Ainda não faz: notificação push com o app fechado, convite por
  e-mail/deep link para definir senha, APK assinado para loja e a
  validação com uso real (fase 7). Nada é fingido.

Convenções da agenda: a **semana começa na segunda-feira**; as janelas
livres são desenhadas entre **06:00 e 22:00 só para exibição** — o horário
é livre, sem expediente, e reservas fora dessa faixa aparecem normalmente.
Todos os horários são exibidos no fuso da clínica (`America/Sao_Paulo`),
independentemente do fuso do aparelho.

- ✅ **Cargo de desenvolvedor (0.22.0)**: papel `desenvolvedor` com as
  mesmas permissões de administração, aplicado à conta do Henrique.
  Na lista de profissionais, o nome dele aparece em gradiente índigo →
  rosé e o detalhe mostra "Desenvolvedor" no lugar das reservas futuras.
  Requer rodar `supabase/migrations/20261214220000_cargo_desenvolvedor.sql`
  no SQL Editor e reimplantar a Edge Function `criar-profissional`
  (ver docs/backend.md). Sem o SQL, o app não mostra o cargo.

Versão atual: **0.25.0**.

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
| Supabase Realtime | Agenda, início, salas, trocas, avisos e chat (mensagens, leitura e "digitando") em tempo real |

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

## Como testar as reservas (fase 4)

Pré-requisito: **salas cadastradas** (administração, abaixo). Sem salas
ativas, o botão Nova reserva abre o estado vazio honesto — é o
comportamento certo, não um erro.

1. **Início** ou **Agenda** → **Nova reserva** (na Agenda, abre no dia
   selecionado).
2. Escolha modalidade (só aparecem salas compatíveis), sala, dia na faixa
   da semana e horário nas rodas. Confira a disponibilidade da sala no dia
   e o resumo; deslize para reservar. A agenda abre no dia da reserva.
3. Tente reservar por cima de uma reserva/bloqueio: o formulário avisa o
   conflito e não deixa confirmar.
4. Ligue **Repetir esta reserva**, escolha semanal/quinzenal e a data de
   término. Se alguma data estiver ocupada, o resultado lista as datas que
   ficaram de fora.
5. Toque numa reserva sua na Agenda → **Editar reserva** (formulário
   pré-preenchido) ou **Cancelar reserva**. Numa série, o cancelamento
   pergunta o alcance: só esta, esta e as futuras ou a série inteira.
   Reserva de outra profissional não mostra ações; reserva passada é só
   consulta.

## Como testar a administração (fase 6)

Entre com a conta da administração. A entrada fica nas
**Configurações** (seção Administração) e na aba **Salas**
(**Gerenciar salas**).

1. **Configurações → Salas → Nova sala**: nome, descrição,
   capacidade e cor; ligue as modalidades que ela atende e cadastre.
   Repita para as outras salas. Sem modalidade ligada, a sala não aparece
   para reserva — a tela avisa.
2. Volte à **Agenda** e faça uma **Nova reserva** na sala criada
   (modalidade → sala compatível → dia → horário → deslizar). É o teste de
   ponta a ponta da fase 4.
3. **Administração → Bloqueios → Novo bloqueio**: escolha a sala e um
   período livre, com motivo. Confira na Agenda; tente reservar dentro do
   bloqueio (o formulário avisa) e tente bloquear por cima da reserva do
   passo 2 (o banco barra com a explicação). Remova o bloqueio e confira
   que a sala volta a aceitar reserva.
4. **Salas → tocar na sala**: edite nome/modalidades e desative a sala —
   ela some da Agenda e das reservas, sem cancelar o que já existe.
   Reative. Sala que já teve reserva não oferece excluir, só desativar.
5. **Modalidades**: confira as 4 semeadas, crie uma de teste, ligue numa
   sala, desative e exclua (sem uso, exclui; com reserva, só desativa).
6. **Profissionais**: confira seu perfil de administração; tente tirar o
   próprio papel/status (a proteção barra). Conta nova continua nascendo
   no painel do Supabase — a tela explica o passo a passo, sem fingir
   convite pelo app.

## Como testar as trocas (fase 5)

Pré-requisitos: **duas contas** (ex.: a administração e uma profissional
criada no painel do Supabase), pelo menos **duas salas** com modalidades
compatíveis entre si e **uma reserva futura de cada conta**, em salas
diferentes.

1. Com a conta A, abra a **Agenda**, toque na sua reserva futura e em
   **Pedir troca de sala**. Escolha a reserva da conta B (use a busca se
   precisar), confira o resumo, escreva uma mensagem se quiser e toque
   em **Enviar pedido de troca**. Você cai na aba **Trocas**, com o
   pedido em **Enviadas**.
2. Com a conta B (outro aparelho ou saindo e entrando), a aba **Trocas**
   mostra o selo de aviso não lido; em **Avisos** está o pedido e em
   **Recebidas** o cartão com as duas reservas. Toque em **Aceitar
   troca** e confirme: as salas invertem na hora — confira na **Agenda**
   das duas contas. O histórico das duas mostra o pedido como aceito.
3. Repita o pedido e, desta vez, **recuse** com a conta B: nada muda nas
   reservas e a conta A recebe o aviso. Depois peça de novo e
   **cancele** o pedido com a conta A, em **Enviadas**.
4. Tente pedir troca para uma reserva cuja modalidade não cabe na sua
   sala (ou na mesma sala da sua): a candidata aparece desabilitada com
   o motivo, sem deixar enviar. Com um pedido pendente aberto, a mesma
   reserva também fica desabilitada (já existe pedido entre o par).
5. Com a conta da administração, confira que reserva de outra pessoa
   **não** oferece **Pedir troca de sala** (só a dona pede; a
   administração edita direto) e que pedidos entre duas profissionais
   aparecem em **De outras profissionais**, onde a administração pode
   aceitar/recusar/cancelar por elas.
6. Toque num aviso não lido para marcar como lido (o selo da aba some)
   e use **Marcar todas como lidas** quando houver vários.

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
src/hooks/            use-agenda-data, use-exchanges-data, use-unread-notifications
src/styles/theme.css  Tokens da identidade (claro/escuro)
assets/logo-*.svg     Marca atual vetorizada (light = contorno, bold = preenchida)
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
4. **Reservas** — criar/editar/cancelar, conflitos, recorrências. ✅
5. **Trocas** — solicitação, aprovação, operação transacional, avisos. ✅
6. **Administração** — profissionais, salas, modalidades, bloqueios. ✅ (adiantada antes da 5)
7. **Validação** — múltiplas contas, permissões, concorrência, uso real.

## Documentos

- [Identidade](docs/identidade.md) — nome, marca, paleta, ícones.
- [Backend](docs/backend.md) — aplicar a migration, convites, salas,
  segurança e testes do anti-conflito.

