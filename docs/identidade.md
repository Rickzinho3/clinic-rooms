# Identidade — Entre Salas

## Nome e conceito

**Entre Salas** — *“A agenda das salas, sem conflito.”*

O nome diz o que o app faz sem soar sistema hospitalar: é o lugar onde as
profissionais se encontram **entre uma sala e outra** para organizar quem usa
cada ambiente, em que horário, sem choque. Curto, fácil de falar no corredor
(“vê lá no Entre Salas”) e sem nenhum termo clínico ou de paciente.

## Marca

## Marca

A marca atual é um **cérebro** em traço preto, em duas variantes:

- **Light** (`assets/logo-light.png` / `assets/logo-light.svg`): contorno,
  é a marca principal — BootScreen, splash nativa, login e demais telas.
- **Bold** (`assets/logo-bold.png` / `assets/logo-bold.svg`): preenchida,
  reservada para ícone do app e tamanhos pequenos, onde o contorno
  perderia leitura.

Os SVGs foram vetorizados dos PNGs do Henrique (Potrace, paths reais,
`fill-rule: evenodd`). No app, o componente `src/components/Logo.tsx`
desenha os mesmos paths com react-native-svg: preto no tema claro,
branco no escuro, sem quadrado de fundo. A BootScreen e a splash
nativa usam sempre a light preta sobre fundo branco, nos dois temas;
a BootScreen mantém o rodapé em duas linhas centralizadas —
“Powered by” e, abaixo, logo Nexus + “Nexus Connect”.

- Área de respiro: pelo menos 1/4 da largura da marca ao redor. Não
  distorcer nem trocar as cores.
- PNGs derivados de ícone podem ser gerados localmente com
  `node scripts/gerar-icones.mjs` (requer `sharp` instalado à parte),
  já com respiro para a máscara do ícone adaptativo.

## Paleta

Branco + verde da marca **Superar Espaço Terapêutico** (cartão da
clínica): fundo branco, verde-azulado como primária e menta clara
como acento. O verde da foto fica em torno de `#31917B`; a primária
usa `#2B7F6B`, um passo mais fundo do mesmo tom para texto branco e
links passarem contraste AA sobre branco. Tokens em
`src/styles/theme.css` (Uniwind) espelhados em `src/lib/theme.ts`
(JS), com a escolha da usuária aplicada em runtime pelo
`AppThemeProvider` (`src/lib/theme-provider.tsx`).

### Claro

| Token | Valor | Uso |
|---|---|---|
| `background` | `#FFFFFF` | fundo branco |
| `surface` | `#FFFFFF` | cartões |
| `surface-muted` | `#EDF5F1` | fundos secundários, chips |
| `foreground` | `#17251F` | texto principal |
| `muted` | `#52665D` | texto secundário |
| `primary` | `#2B7F6B` | ações, links, aba ativa |
| `on-primary` | `#FFFFFF` | texto sobre a primária |
| `primary-soft` | `#DDF1E9` | fundos de destaque suaves |
| `accent` | `#7AC7AD` | menta da marca, destaque |
| `accent-strong` | `#24765F` | menta quando é texto (contraste AA) |
| `destructive` | `#B3261E` | erros, cancelar |

### Escuro

| Token | Valor | Uso |
|---|---|---|
| `background` | `#0B1713` | fundo escuro esverdeado |
| `surface` | `#13211C` | cartões |
| `surface-muted` | `#1B2C25` | fundos secundários, chips |
| `foreground` | `#EEF6F2` | texto principal |
| `muted` | `#A9BDB3` | texto secundário |
| `primary` | `#63C7A8` | ações, links, aba ativa |
| `on-primary` | `#06231B` | texto sobre a primária |
| `primary-soft` | `#173A30` | fundos de destaque suaves |
| `accent` | `#8ED8BE` | menta da marca |
| `accent-strong` | `#A9E8D2` | menta em texto |
| `destructive` | `#F28B82` | erros, cancelar |

### Personalização (0.33.0)

Em **Configurações → Personalização**, cada pessoa escolhe o tema
(Claro / Escuro / Sistema, padrão Sistema) e a cor primária: Verde
(marca Superar, padrão), Azul, Roxo, Laranja, Rosa ou Ciano — cada
uma com variantes claro/escuro de `primary`, `on-primary` e
`primary-soft` em contraste AA. A escolha vale na hora, fica guardada
neste aparelho (AsyncStorage) e alimenta ao mesmo tempo os tokens JS
e as variáveis CSS do Uniwind. O acento menta, as cores das salas, os
verdes das bolhas do chat e o gradiente do desenvolvedor não mudam.
BootScreen e splash continuam brancas com a logo preta.

## Tipografia

- Interface: fonte do sistema (San Francisco no iOS, Roboto no Android) —
  legível, nativa e sem download. Títulos em peso 700, corpo 400/500.
- Números de horário: manter tabular quando a agenda entrar (fase 3), para
  as colunas não dançarem.

## Ícones

**Material Symbols Rounded** (Google), sempre — nada de lucide.

- Pacote npm: `@expo-google-fonts/material-symbols-rounded` (a fonte Rounded
  vem no pacote; nenhum arquivo de fonte é commitado neste repo).
- Carregamento: `expo-font` no layout raiz, pesos Regular e Regular_Filled.
- Uso: componente tipado `src/components/MaterialSymbol.tsx`, com o nome em
  **snake_case** igual ao site fonts.google.com/icons
  (ex.: `calendar_month`, `meeting_room`, `swap_horiz`). A fonte usa
  ligaduras: o nome vira o desenho.
- `filled` para estado ativo/selecionado (ex.: aba atual); contorno no resto.
- Ícone novo: conferir o nome exato no site e adicionar à lista tipada do
  componente.
