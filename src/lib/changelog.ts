/**
 * Changelog do Superar — fonte única das novidades por versão,
 * exibido em Configurações → Changelog (mesma premissa do Orbit).
 *
 * Regra: toda entrega que sobe a versão adiciona uma entrada aqui,
 * no mesmo commit do bump, com o que a equipe percebe de novo em
 * pt-BR. Versão mais recente primeiro. Nada de item que não existe.
 */

export type ChangelogEntry = {
  version: string;
  /** Data do lançamento, quando conhecida (AAAA-MM-DD). */
  date?: string;
  items: string[];
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "1.22.0",
    date: "2026-12-24",
    items: [
      "Polimento de movimento: trocar de aba agora é instantâneo, avisos e agenda respondem mais rápido, a tela principal entra em cascata suave, botões e linhas afundam de leve ao tocar e o aparelho vibra de leve ao girar o seletor de horário, encaixar uma folha e confirmar uma reserva. Áreas de toque pequenas do chat ficaram maiores sem mudar o visual.",
    ],
  },
  {
    version: "1.21.0",
    date: "2026-12-24",
    items: [
      "Aviso de renovação de reserva recorrente: quando a série de 8 semanas está acabando, chega uma notificação às 8h da manhã perguntando se quer renovar por mais 8 semanas — tocar abre a nova reserva já preenchida com sala, modalidade, horário e frequência. Dá pra desligar e escolher a antecedência (1 semana antes, 1 dia antes ou no dia da última reserva) em Configurações → Notificações.",
    ],
  },
  {
    version: "1.20.0",
    date: "2026-12-23",
    items: [
      "Tela principal nova: card com a sua próxima reserva (ou quantas salas estão livres, com botão de nova reserva), kanban de salas agora em colunas Livres, Ocupadas e Bloqueadas para arrastar para o lado, e lista de hoje e amanhã em cards com horário em destaque, foto de quem reservou e selo de agora ou em quanto tempo começa.",
    ],
  },
  {
    version: "1.19.4",
    date: "2026-12-19",
    items: [
      "Chat reorganizado por dentro, sem mudar o comportamento: os registros de ações das mensagens e da galeria agora acontecem depois das funções da tela, do jeito que as regras novas do React pedem. É a correção que deixa a verificação automática de código (lint) verde de novo.",
    ],
  },
  {
    version: "1.19.3",
    date: "2026-12-18",
    items: [
      "Cadastro de profissional: a conferência de permissão no servidor agora lê o próprio perfil com a sessão de quem chama e usa as chaves novas do Supabase, sem depender das chaves legadas desativadas. Sem rebuild: vale ao reimplantar a função criar-profissional.",
    ],
  },
  {
    version: "1.19.2",
    date: "2026-12-18",
    items: [
      "Cadastro de profissional pela administração corrigido no servidor: a função criar-profissional usa só as colunas reais do perfil (sem a coluna cor, que não existe) e aceita admin ou desenvolvedor ativo. Sem rebuild: vale ao reimplantar a função no Supabase.",
    ],
  },
  {
    version: "1.19.1",
    date: "2026-12-17",
    items: [
      "Chat sem vazio nem piscada ao fechar a folha de fotos ou o teclado: a conversa desce já com as mensagens antigas no lugar, sem aquele espaço vazio no topo.",
    ],
  },
  {
    version: "1.19.0",
    date: "2026-12-17",
    items: [
      "Folha do clip colada no teclado: ao abrir o teclado ela sobe junto, atrás dele, sem aparecer antes; ao fechar, desce junto, sem ficar por último. O campo acompanha o teclado igual ao WhatsApp.",
      "Fechar a folha de fotos não pesa mais no chat: a conversa se move por deslocamento, sem redesenhar a lista a cada instante, e a galeria fica pronta pra reabrir.",
      "Aviso de nova versão mesmo com o app fechado: quando sair uma atualização do Superar, chega notificação (dá pra desligar em Configurações → Notificações → Atualizações do app).",
    ],
  },
  {
    version: "1.18.0",
    date: "2026-12-17",
    items: [
      "Folha do clip igual ao WhatsApp: ela já fica montada atrás do teclado, no tamanho exato dele. Tocar no clip só baixa o teclado e revela as fotos, sem flash e sem o campo descer; tocar no campo ou no clip de novo traz o teclado cobrindo a folha, com o campo parado.",
      "Galeria do clip leve ao rolar: só as fotos perto da tela ficam montadas e as miniaturas usam cache, então carregar muitas páginas não trava mais.",
    ],
  },
  {
    version: "1.17.1",
    date: "2026-12-17",
    items: [
      "Correção urgente: abrir uma conversa não fecha mais o app. O espaçamento entre mensagens agora é calculado sem ler um dado que a lista não entrega.",
    ],
  },
  {
    version: "1.17.0",
    date: "2026-12-17",
    items: [
      "Espaçamento das mensagens regular: sequência da mesma pessoa fica juntinha e a troca de pessoa ganha respiro, sem os buracos irregulares da lista nova.",
      "Folha do clip sem flash ao abrir com o teclado aberto e, ao fechar, o teclado volta no lugar dela com o campo parado, sem descer e subir de novo.",
      "Menu de ações do botão + abre acima do input sem fechar o teclado.",
      "Mensagem da conversa que você já está vendo não vira notificação por cima dela; outra conversa continua avisando normal.",
      "Nova versão do app avisa por notificação ao voltar ao app, uma vez por versão; tocar abre Configurações → Atualizações.",
    ],
  },
  {
    version: "1.16.4",
    date: "2026-12-17",
    items: [
      "Correção da atualização do servidor da lista de conversas: ela agora apaga e recria a consulta do zero, para rodar de novo sem ficar presa numa versão antiga com coluna errada.",
    ],
  },
  {
    version: "1.16.3",
    date: "2026-12-17",
    items: [
      "Correção da lista de conversas: se a consulta nova do servidor estiver com uma coluna errada, o app volta ao caminho antigo em vez de mostrar erro, e a atualização do servidor recria a consulta com as colunas certas (kind, não tipo).",
    ],
  },
  {
    version: "1.16.2",
    date: "2026-12-17",
    items: [
      "Correção da atualização do servidor da lista de conversas: a foto da profissional é lida do caminho certo do perfil (avatar_path), com todas as colunas da consulta conferidas contra o banco real.",
    ],
  },
  {
    version: "1.16.1",
    date: "2026-12-17",
    items: [
      "Correção da atualização do servidor da lista de conversas: o nome da profissional é lido da coluna certa do perfil, para a lista carregar numa consulta só.",
    ],
  },
  {
    version: "1.16.0",
    date: "2026-12-17",
    items: [
      "Chat bem mais leve: digitar não redesenha mais a conversa inteira, só as mensagens visíveis são montadas e enviar aparece na hora, sem a animação que segurava a bolha.",
      "Foto do chat reaproveita a imagem já baixada no aparelho, sem baixar de novo ao rolar ou reabrir a conversa.",
      "Abrir conversa e carregar a lista fazem menos consultas ao servidor, e o cache local não regrava o histórico à toa.",
    ],
  },
  {
    version: "1.15.5",
    date: "2026-12-17",
    items: [
      "Folha do clip abre já com as fotos no lugar, com skeletons no tamanho de cada foto enquanto carregam, em vez de esperar a galeria reler o aparelho a cada abertura.",
      "Teclado não fica mais por cima dos campos nos cadastros em etapas (nova profissional, sala, modalidade, bloqueio e reserva) nem nas telas de formulário: o card e a tela acompanham o teclado.",
    ],
  },
  {
    version: "1.15.4",
    date: "2026-12-17",
    items: [
      "Foto escolhida na galeria da folha do clip volta a abrir para envio no app instalado, em vez de mostrar erro ao ler a foto.",
    ],
  },
  {
    version: "1.15.3",
    date: "2026-12-17",
    items: [
      "Correção interna para a verificação automática de código passar: nada muda no uso do app.",
    ],
  },
  {
    version: "1.15.2",
    date: "2026-12-17",
    items: [
      "Menu de ações do campo de mensagem agora é o dropdown padrão do app, com a mesma animação dos outros menus.",
    ],
  },
  {
    version: "1.15.1",
    date: "2026-12-17",
    items: [
      "Folhas de baixo voltam a subir e descer animadas em todo o app, em vez de só aparecer e sumir; a folha do clip continua trocando com o teclado sem mexer o campo de mensagem.",
    ],
  },
  {
    version: "1.15.0",
    date: "2026-12-17",
    items: [
      "Foto do chat aparece na hora na conversa, com o progresso do envio na própria foto, igual ao WhatsApp: tirar ou escolher a foto não trava mais esperando ela ser preparada.",
      "Documento também mostra o progresso do envio; se falhar, a mensagem fica marcada para tentar de novo sem perder a legenda.",
      "Menu de ações do campo de mensagem com ícone e textos alinhados no centro.",
    ],
  },
  {
    version: "1.14.3",
    date: "2026-12-17",
    items: [
      "Menu de ações do campo de mensagem abre e fecha com a mesma animação suave dos outros menus, sem animar o campo.",
    ],
  },
  {
    version: "1.14.2",
    date: "2026-12-17",
    items: [
      "Legenda de foto e documento sem contar a altura do teclado duas vezes: o campo fica embaixo, acima do teclado, sem subir em etapas.",
    ],
  },
  {
    version: "1.14.1",
    date: "2026-12-17",
    items: [
      "Legenda de foto e documento fica embaixo, acima do teclado, como na conversa.",
      "O campo de mensagem aparece seco acima do teclado, sem subir junto com a animação dele.",
    ],
  },
  {
    version: "1.14.0",
    date: "2026-12-17",
    items: [
      "Campo de mensagem próprio do Superar, sem as animações do componente anterior: aparece seco acima do teclado, igual ao WhatsApp, e só cresce de forma gradual quando a mensagem quebra em várias linhas.",
      "Ao citar uma mensagem, o balão da citação aparece dentro do próprio campo, com nome, texto e botão para cancelar.",
      "Foto e documento não ficam mais presos no campo: ao selecionar, abre uma tela própria de envio, com campo de legenda embaixo.",
    ],
  },
  {
    version: "1.13.6",
    date: "2026-12-17",
    items: [
      "Folha de anexos do clip: corrigido o recálculo da altura ao abri-la com o teclado ativo, para ela ficar no lugar do teclado sem preencher a tela.",
    ],
  },
  {
    version: "1.13.5",
    date: "2026-12-17",
    items: [
      "Folha de anexos do clip: abrindo com o teclado aberto, ela aparece exatamente na altura dele, no lugar dele, sem o campo de mensagem se mover. Arrastando para cima, ela preenche a tela por cima do campo parado.",
    ],
  },
  {
    version: "1.13.4",
    date: "2026-12-17",
    items: [
      "Folha de anexos do clip igual ao WhatsApp: arrastando ela para cima, o campo de mensagem fica parado onde estava e a folha passa por cima dele até preencher a tela. Abrindo com o teclado aberto, ela já sobe de uma vez para preencher a tela.",
    ],
  },
  {
    version: "1.13.3",
    date: "2026-12-17",
    items: [
      "A folha de anexos do clip ficou colada nas laterais e embaixo, igual às outras, e abre exatamente na altura do teclado sem o campo de mensagem se mover. Arrastando ela para cima, preenche a tela e só então a galeria de fotos rola, igual ao WhatsApp.",
    ],
  },
  {
    version: "1.13.2",
    date: "2026-12-16",
    items: [
      "A folha de anexos do clip agora abre abaixo do campo de mensagem, empurrando ele para cima e ocupando o lugar do teclado, igual ao WhatsApp. Arrastar pela alça fecha a folha e o campo desce de volta.",
    ],
  },
  {
    version: "1.13.1",
    date: "2026-12-16",
    items: [
      "Campo de mensagem do chat alinhado: pílula e bolha de enviar com a mesma altura, clip, câmera e texto centrados na vertical. A permissão de fotos da galeria do clip foi reforçada e, sem acesso à leitura embutida, dá para escolher a foto pelo seletor do sistema.",
    ],
  },
  {
    version: "1.13.0",
    date: "2026-12-16",
    items: [
      "Campo de mensagem do chat igual ao WhatsApp: pílula com clip e câmera dentro e bolha de enviar ao lado. O clip abre Documento e as fotos do aparelho abaixo do campo, e o + fica só para ações do app, como enviar sua próxima reserva.",
    ],
  },
  {
    version: "1.11.9",
    date: "2026-12-16",
    items: [
      "Campo de mensagem do chat colado acima do teclado também com navegação por botões: a conta não usa mais a posição reportada da janela, que descia o campo nesse tipo de aparelho.",
    ],
  },
  {
    version: "1.11.8",
    date: "2026-12-16",
    items: [
      "Campo de mensagem do chat agora fica colado acima do teclado em qualquer aparelho, inclusive com barra de navegação maior.",
    ],
  },
  {
    version: "1.11.7",
    date: "2026-12-16",
    items: [
      "Botão de enviar do chat agora usa o ícone Send.",
    ],
  },
  {
    version: "1.11.6",
    date: "2026-12-16",
    items: [
      "Rodas de horário da reserva e do bloqueio não ficam mais indo e voltando ao ajustar o fim ou usar os atalhos de horário.",
    ],
  },
  {
    version: "1.11.5",
    date: "2026-12-16",
    items: [
      "Verificar atualização agora leva um tempo mínimo de busca, sem os textos piscando ao tocar no botão.",
    ],
  },
  {
    version: "1.11.4",
    date: "2026-12-16",
    items: [
      "Mensagem apagada no chat mostra só o horário, sem os ticks de leitura.",
    ],
  },
  {
    version: "1.11.3",
    date: "2026-12-16",
    items: [
      "Tocando na foto do grupo, dá para ver a foto completa em tela cheia.",
    ],
  },
  {
    version: "1.11.2",
    date: "2026-12-16",
    items: [
      "Tocando na foto do grupo, a administração pode adicionar, trocar ou excluir a foto, com confirmação antes de excluir.",
    ],
  },
  {
    version: "1.11.1",
    date: "2026-12-16",
    items: [
      "Perfil do grupo sem campos na tela: a descrição aparece como texto e a administração edita nome e descrição pelo menu no canto superior direito, no modal de edição.",
      "Menu da mensagem no chat abre mais rápido ao segurar a mensagem.",
    ],
  },
  {
    version: "1.11.0",
    date: "2026-12-16",
    items: [
      "Perfil do grupo igual ao WhatsApp: foto, nome, descrição e participantes em tela própria. Só a administração altera nome, foto e descrição.",
      "Botão Mensagem no perfil de qualquer pessoa, levando direto ao chat com ela.",
      "Ao abrir o menu pelo +, os atalhos da barra somem, já que eles aparecem no menu aberto.",
      "Botão Verificar novamente em Atualizações sem pulo ao tocar.",
    ],
  },
  {
    version: "1.10.5",
    date: "2026-12-16",
    items: [
      "Campo do chat acima do teclado também no aplicativo instalado: no APK o Android não levanta o campo sozinho como no Expo Go, então agora o app compensa a altura do teclado só quando a tela não encolhe.",
    ],
  },
  {
    version: "1.10.4",
    date: "2026-12-16",
    items: [
      "Campo do chat colado acima do teclado, sem subir lá pra cima nem animar passo a passo: quem levanta o campo é o próprio Android, e baixar o teclado tira o foco.",
    ],
  },
  {
    version: "1.10.3",
    date: "2026-12-16",
    items: [
      "Campo do chat sem animação e sem pulo ao abrir o teclado: ele só aparece acima do teclado, e baixar o teclado tira o foco do campo.",
    ],
  },
  {
    version: "1.10.2",
    date: "2026-12-16",
    items: [
      "Correção: a tela de perfil abria com erro de compilação; agora abre normalmente.",
    ],
  },
  {
    version: "1.10.1",
    date: "2026-12-16",
    items: [
      "Fechar o perfil não apaga mais o conteúdo antes da animação: a tela sai inteira, igual ao WhatsApp.",
      "Campo do chat sem pulo ao abrir o teclado: ele só aparece acima do teclado, e baixar o teclado tira o foco do campo.",
    ],
  },
  {
    version: "1.10.0",
    date: "2026-12-16",
    items: [
      "Perfil sem cargo e status duplicados debaixo do nome; eles ficam só nas Informações.",
    ],
  },
  {
    version: "1.9.2",
    date: "2026-12-16",
    items: [
      "Abrir e fechar o perfil não mostra mais fundo branco: a transição usa a cor do tema e o conteúdo fica até a tela fechar.",
    ],
  },
  {
    version: "1.9.0",
    date: "2026-12-16",
    items: [
      "Tela de perfil igual ao WhatsApp: foto quase no topo, nome e cargo embaixo, sem título centralizado.",
      "No perfil do desenvolvedor, dois botões redondos de contato: Mensagem, que abre o chat direto no app, e WhatsApp.",
    ],
  },
  {
    version: "1.8.0",
    date: "2026-12-16",
    items: [
      "Perfil no chat igual ao WhatsApp: tocar no cabeçalho da conversa, na foto da lista ou em Ver perfil abre a tela própria da pessoa, com foto, nome, e-mail, papel e status.",
      "No grupo, tocar em quem enviou a mensagem continua abrindo o perfil na folha inferior, sem sair da conversa.",
    ],
  },
  {
    version: "1.6.0",
    date: "2026-12-16",
    items: [
      "Nova profissional, nova modalidade e novo bloqueio agora abrem em etapas dentro do app, igual à Nova reserva e à Nova sala.",
      "Profissional: nome e e-mail, papel e senha inicial, resumo. Modalidade: nome, descrição e status, resumo. Bloqueio: sala, período, motivo e resumo.",
    ],
  },
  {
    version: "1.5.1",
    date: "2026-12-16",
    items: [
      "Correção: o cadastro de nova sala em etapas abria com erro; agora abre normalmente.",
      "Nos cadastros em etapas, rolar o conteúdo não fecha mais a janela; para fechar arrastando, use a alça no topo.",
    ],
  },
  {
    version: "1.5.0",
    date: "2026-12-16",
    items: [
      "Nova sala agora abre em etapas dentro do app, igual à Nova reserva: nome e cor, detalhes e modalidades, resumo.",
      "O botão Adicionar em Administração → Salas e o cadastro da primeira sala no Novo bloqueio abrem o mesmo cadastro em etapas.",
    ],
  },
  {
    version: "1.4.0",
    date: "2026-12-16",
    items: [
      "Nova reserva agora abre em etapas dentro do app, sem sair da Agenda: modalidade e sala, dia e horário, repetição e resumo.",
      "O botão Nova reserva da Agenda, o + do menu e o Reservar das Salas abrem o mesmo cadastro em etapas.",
    ],
  },
  {
    version: "1.3.3",
    date: "2026-12-15",
    items: [
      "Correção: o botão Responder voltou a aparecer na notificação de mensagem do chat.",
    ],
  },
  {
    version: "1.3.2",
    date: "2026-12-15",
    items: [
      "Responder mensagem pela notificação agora funciona mesmo fora do app ou com ele fechado, e a resposta aparece logo abaixo da mensagem recebida.",
      "Campo de mensagem do chat com folga segura acima do teclado em qualquer aparelho.",
      "Fotos do chat até 25 MB: tirar foto pela câmera não esbarra mais no limite antigo.",
    ],
  },
  {
    version: "1.3.1",
    date: "2026-12-15",
    items: [
      "O app agora aparece como Superar na tela inicial do celular.",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-12-15",
    items: [
      "Notificações no celular: troca de sala pedida, aceita ou recusada, reserva criada para você e lembrete antes da sessão.",
      "Mensagem do chat chega como notificação, com campo para responder sem abrir o app.",
      "Novo módulo Notificações nas Configurações: liga e desliga por tipo e escolhe a antecedência do lembrete.",
      "Correção nos Bloqueios: sala inativa mostra o nome, não mais o código interno.",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-12-15",
    items: [
      "Novo módulo Changelog nas Configurações, com as novidades de cada versão.",
      "Correção na reserva: o campo Profissional responsável mostra o nome, não mais o código interno.",
      "Logo da tela de abertura menor e sem corte nas bordas.",
    ],
  },
  {
    version: "1.1.2",
    date: "2026-12-15",
    items: [
      "Perfil com menu na tela inicial: ver perfil e sair pelo avatar.",
      "Sair de uma conversa do chat agora desliza de volta para a lista.",
      "Configurações reorganizadas na ordem do Orbit.",
      "Apagar arquivos de atualização em Configurações → Armazenamento.",
      "Folga da barra inferior só nas telas onde ela aparece.",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-12-15",
    items: [
      "Lançamento oficial para a equipe.",
      "Agenda em semana e mês, em tempo real, com reservas sem conflito e recorrências.",
      "Trocas de sala com aprovação e avisos dentro do app.",
      "Chat da equipe, com conversas em grupo e diretas.",
      "Atualização dentro do app: aviso ao abrir e download em Configurações → Atualizações.",
    ],
  },
];
