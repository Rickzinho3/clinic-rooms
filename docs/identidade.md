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

Verde-petróleo acolhedor (confiança, calma de clínica sem frieza), terracota
(calor humano, usado com parcimônia) e fundo areia (papel, não branco de
hospital). Tokens em `src/styles/theme.css` (Uniwind) espelhados em
`src/lib/theme.ts` (JS).

### Claro

| Token | Valor | Uso |
|---|---|---|
| `background` | `#FAF6F0` | fundo areia |
| `surface` | `#FFFDF9` | cartões |
| `surface-muted` | `#F1E9DD` | fundos secundários, chips |
| `foreground` | `#1C2A26` | texto principal |
| `muted` | `#54665F` | texto secundário |
| `primary` | `#0E7C6B` | ações, links, aba ativa |
| `on-primary` | `#FFFFFF` | texto sobre a primária |
| `primary-soft` | `#DCEFE9` | fundos de destaque suaves |
| `accent` | `#D96C4A` | terracota decorativo / marca |
| `accent-strong` | `#A8431F` | terracota quando é texto (contraste AA) |
| `destructive` | `#B3261E` | erros, cancelar |

### Escuro

| Token | Valor | Uso |
|---|---|---|
| `background` | `#101613` | fundo |
| `surface` | `#1A211E` | cartões |
| `surface-muted` | `#232C28` | fundos secundários, chips |
| `foreground` | `#EEF3F0` | texto principal |
| `muted` | `#A7B8B1` | texto secundário |
| `primary` | `#3EC6AE` | ações, links, aba ativa |
| `on-primary` | `#05231C` | texto sobre a primária |
| `primary-soft` | `#17332C` | fundos de destaque suaves |
| `accent` | `#F08A63` | terracota |
| `accent-strong` | `#F5A583` | terracota em texto |
| `destructive` | `#F28B82` | erros, cancelar |

O tema segue o sistema (claro/escuro automático). Texto principal e
secundário, primária sobre fundo e branco sobre primária atendem contraste
AA nos dois temas; a terracota pura (`accent`) é decorativa — para texto,
use `accent-strong`.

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
