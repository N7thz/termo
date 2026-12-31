# Termo: brief de design

Versão mínima, escrita a partir do código e do README em 2026-11-23 (a entrevista foi pulada).
O que não foi confirmado pelo usuário está marcado "(assumed)" ou em Open questions.

## Product

Terminal para Windows inspirado no Warp, em Tauri 2 + React + xterm.js. Abas e perfis numa lateral no
estilo do Dia, blocos por comando, IA pelo Claude Code e uma aba dedicada ao Claude Code.

## Audience and voice

- Desenvolvedor que passa o dia no terminal e no Claude Code, no Windows (o próprio autor).
- Interface e textos em português do Brasil, frases curtas e diretas, sem jargão de marketing.

## Mood

Calmo e denso, como um app nativo: materiais translúcidos, cantos arredondados, sombras suaves,
movimento com mola e respeito a "reduzir movimento". A cor aparece pouco e significa algo
(estado, tipo de aba, perfil). (assumed: deduzido das classes e do README)

## Brand

- Design system source: `src/tailwind.css` (tokens `--bg`, `--surface`, `--text`, `--muted`, `--accent`,
  `--claude`, materiais e sombras) e `src/lib/ui.ts` (botões, tooltips, menus).
- Todas as cores vêm do tema escolhido (`src/features/theme`), incluindo os tons `--tone-*` derivados
  das cores ANSI do terminal. Nunca hex fixo em componente.
- Tipografia: a fonte escolhida pela pessoa (Configurações > Fonte) vale para o app todo, interface e terminal; JetBrains Mono é só o padrão.
- Ícones: lucide-react, mais o ícone próprio do Claude.

## References

- Warp: blocos por comando, linha de contexto, caixa de entrada. (assumed: o que levar e o que evitar
  não foi perguntado)
- Dia / Arc: lateral com perfis, grupos e abas fixadas.

## Constraints

- Windows 10/11, WebView2. `html` em 16px (1rem = 16px), tamanho da interface por zoom do webview.
- Temas claros e escuros; contraste alto e transparência reduzida respeitados.

## Decisions log

- 2026-11-23: entrevista de setup pulada pelo usuário; brief escrito a partir do código.
- 2026-11-23: sem ferramenta de design; o código é a fonte do design system (import não se aplica).
- 2026-11-23: modos do terminal (PowerShell 7, Windows PowerShell, cmd, WSL, Claude Code) se distinguem
  por ícone + tom do tema, na aba, na lateral, nos menus e numa faixa fina no topo do terminal.
- 2026-11-23: imagens na entrada do terminal (linha do xterm e caixa estilo Warp): colar ou arrastar põe o
  caminho na linha, entre aspas no formato do shell (imagem copiada vira PNG em %TEMP%\termo-paste), e
  mostra uma faixa de miniaturas acima da linha de comando; Enter limpa a faixa. No Claude Code o Ctrl+V
  continua anexando pelo próprio Claude, agora com a miniatura. Arrastar solta na aba com foco.
- 2026-11-24: Configurações saíram do popover de 320px e viraram tela própria sobre o terminal (como Temas
  e Sessões): lateral com as seções (Geral, Terminal, Fonte, Imagem de fundo, Destaques, Avisos e sistema)
  que acompanha a rolagem, conteúdo em cartões de até 680px e busca no cabeçalho (Ctrl+F, sem acento,
  com "Nada encontrado" + Limpar). Escolhido pelo usuário: lateral + conteúdo, com busca. Salva na hora;
  o cabeçalho mostra "Salvo" por ~2 s ou "Não deu para salvar · Tentar de novo". Esc limpa a busca e depois
  fecha. Temas abre por cima e volta para a tela. Abaixo de 768px a lateral some e fica a busca.
- 2026-11-25: central de avisos própria: sino na barra de título (ao lado de Sessões) com o número de não
  lidas ao lado do ícone, no mesmo padrão do indicador de Sessões (amarelo do tema com permissão pendente).
  Painel suspenso de 380px, não tela inteira, porque aviso se olha rápido. Pedidos de permissão pendentes
  ficam no topo; o resto por dia. Registra mesmo com o Termo em foco; das sessões do coord, só "concluiu o
  plano" e "terminou/falhou" (segundo plano), para não virar ruído. Aprovado pelo usuário.
- 2026-11-25: worktree e nota por aba entram nos padrões existentes: janela de diálogo como a de Layouts, item
  no menu da seta do +; a nota é uma terceira linha no cartão da aba (ícone de nota + última linha).
- 2026-11-26: tela de carregamento da janela (`#boot` no index.html + public/boot.js, some por `bootDone()`
  quando as configurações e a sessão chegam). Ícone + "Termo" com cursor piscando no `--accent`, entrada com
  fade subindo; barra fina só após 400 ms (abertura rápida não pisca nada); após 8 s, "Está demorando mais que o
  normal" + Fechar. A camada toda arrasta a janela. Cores do último tema guardadas (localStorage para a página,
  arquivo `window-color` para a janela nativa pelo Rust), porque o tema só é conhecido depois que o JS carrega.
  Reduzir movimento: sem animação. Aprovado pelo usuário, que pediu a animação.
- 2026-11-26: brilho do tema atrás do terminal (escolhido: "brilho suave", com chave e intensidade). Dois halos
  radiais parados: `--accent` no alto à esquerda e um tom ANSI (magenta, ou ciano/azul se o magenta for quase o
  destaque) embaixo à direita, sobre o fundo do terminal; um por cartão. Pico de 30% (escuro) / 18% (claro) em
  100%, padrão ligado em 50%, ajuste 10–100% em Configurações › Imagem de fundo › "Brilho do tema". Some quando
  há imagem atrás do terminal; com contraste alto ou transparência reduzida fica só a cor lisa. O xterm fica
  transparente mantendo o RGB do fundo (`#rrggbb00`), para o contraste mínimo calcular contra a cor certa.
- 2026-11-26: o brilho saiu de dentro do terminal e foi para as bordas da janela (pedido do usuário; escolhido
  "moldura da janela"). Fica na moldura (`-z-1` na raiz, `isolate`), atrás da lateral, da barra e das frestas; o
  cartão do terminal voltou a ser liso e opaco. Halos: destaque no alto ao longo da barra, tom ANSI embaixo à
  esquerda (o canto de baixo à direita fica escondido pelo cartão). Pico claro subiu para 24%. Convive com a
  imagem de fundo.
- 2026-11-30: página Sessões vira painel por aba (pedido pelo gerente de sessões, confirmado pelo usuário; feito por
  partes, esta é a primeira). Um cartão por aba do Termo com Claude: número da aba, nome (o mesmo da lateral), estado
  (trabalhando no acento, esperando você em amarelo, terminou em verde, parada em cinza), projeto, "ativa há X",
  tarefa (coord, senão o último pedido; "Sem pedido ainda" em cinza), barra do plano e selos pronto · testes · na
  tela · commit. Escolhas do usuário: "testes" e "na tela" lidos da última resposta da sessão (frases como "não vi na
  tela", "testes passaram"), com a frase no tooltip e clique para corrigir à mão (borda tracejada = marcado por você;
  fica no navegador); "Ver conversa" abre no cartão o último pedido e a última resposta; "Mandar recado" vai pelo
  Gerente (o agente sessoes manda com SendMessage), porque o Termo não fala o protocolo entre sessões do Claude Code;
  sessões sem aba (segundo plano, outras janelas) continuam embaixo em "Sem aba no Termo", e as Concluídas no fim.
  "Pede atenção" no topo: esperando você, arquivo sem commit em comum com outra aba (ícone de embaralhar + chip
  "aba N" que leva à aba), pronta sem ver na tela ou sem testes, pronta com arquivos sem commit. Os selos só aparecem
  depois da primeira resposta. Abas sem Claude numa linha de chips no fim do painel. Commit vem do git da pasta
  cruzado com os arquivos que a sessão editou (Edit/Write da conversa); git sem resposta = "?" e nunca zero. Um erro
  no painel não derruba a página (error boundary com "Tentar de novo").
- 2026-11-30: links de sessão (pedido pelo gerente de sessões). No terminal, "aba N" (só se a aba existe), o id curto
  de uma sessão viva (`4a8d6771`) e o nome de recado (`termo-48`) viram links sublinhados que levam à aba com um
  clique, como os outros links do terminal; a dica ao parar o mouse diz para onde vai. Sessão viva sem aba neste
  Termo: sem sublinhado nem cursor de mão, e a dica explica ("não tem aba aberta neste Termo"). O id de sessão ganha
  do link de hash do git no mesmo lugar. `termo focus`/`--tab` aceitam o id (6+ caracteres) ou o nome de recado.
- 2026-11-30: visão dos servidores rodando (escolhido pelo usuário: visão geral, nome do projeto e cartão clicável).
  Botão na barra inferior com o resumo ("loja :5173" com um; "1 com erro · 2 no ar · 1 subindo" com vários; some
  sem servidor) que abre um painel suspenso no padrão do sino: uma linha por servidor, falhas primeiro e o resto na
  ordem das abas (parados por você ficam de fora). Cada linha: ponto, projeto, porta (+N), estado, tempo ou
  erros, "aba N · nome", e três botões de ícone com largura fixa (Abrir, ou Ver o erro quando falhou; Reiniciar;
  Parar, ou Forçar parada). Clicar na linha leva à aba. Projeto = pasta onde o comando rodou (seguindo `cd x &&`),
  com o pai quando o nome é genérico (src, web, app, api...): "loja/web" (escolha do usuário: pasta, não o
  package.json). Na barra do servidor o projeto vem depois do estado; quem encolhe primeiro é o comando, depois o
  projeto, e o estado nunca é cortado. No cartão da lateral a porta abre o endereço (Ctrl+clique no navegador) e
  "N erros" leva à linha; o projeto não entra no cartão porque a pasta já está na segunda linha. A linha do
  servidor também aparece nas abas com o Claude.
- 2026-12-01: primeiro acesso (escolhido pelo usuário: assistente em passos, com tema e fonte, shell e pasta, perfis,
  Claude e sistema). Tela sobre o terminal como Configurações, com 5 passos (Boas-vindas, Aparência, Shell e pasta,
  Perfis, Claude e sistema), pontos de progresso no cabeçalho ("2 de 5" abaixo de 640px), "Pular tudo", Voltar e
  Continuar/Começar no rodapé. Grava na hora com o mesmo indicador "Salvo" das Configurações; reusa as seções de Fonte
  e de Avisos e sistema e o import (só importar, nas Boas-vindas). Aparência tem Sistema/Claro/Escuro, "Ver todos os
  temas" (Temas abre por cima e volta) e uma prévia de terminal nas cores e fonte escolhidas. Aparece só sem
  `settings.json` (`setupDone` falso); arquivo antigo sem o campo conta como visto. A primeira aba só abre ao concluir,
  já com o shell, a pasta e o perfil escolhidos (Claude se a chave estiver ligada). "Abrir já no Claude Code" fica
  desabilitado com nota quando o Claude Code não está instalado. Enter avança, Esc volta, Alt+←/→ navega, Tab fica
  preso no assistente. Configurações › Geral ganha "Primeiro acesso · Refazer".
- 2026-12-01: `settings.json` ilegível (escolhido pelo usuário entre três opções: "já visto" + aviso no sino). Arquivo
  existente conta como primeiro acesso visto, mesmo sem nada aproveitável, para quem já usa o Termo não cair nas
  boas-vindas. A perda deixa de ser silenciosa: um aviso na central ("Parte das configurações voltou ao padrão" ou
  "As configurações voltaram ao padrão", ícone de arquivo com alerta no amarelo do tema) diz onde ficou a cópia do
  original (`settings.json.bad-<segundos>`); o clique abre a pasta das configurações. O sino abre sozinho nessa
  abertura, uma vez, para o aviso não passar despercebido. Só a janela principal.
- 2026-12-01: página de apresentação (`site/public`, GitHub Pages em n7thz.github.io/termo). Responde à pergunta do
  público: o Termo é distribuído, com download público. CSS puro, sem Tailwind (escolha do usuário: página única, sem
  build), com os tokens dos temas Termo Escuro e Termo Claro seguindo o tema do sistema. O botão baixa o `.exe` da
  última release pela API do GitHub e, se ela falhar ou sem JS, leva à página da release. Prints reais tirados do Termo
  de dev (o próprio repositório como conteúdo), recortados no que cada recurso mostra; no celular rolam de lado em
  tamanho legível. Vídeo de demonstração feito com o snapcn (Remotion) em `site/video`, numa seção própria com play;
  o topo mostra o print da janela. Brilho do tema no pico (destaque no alto à esquerda, magenta embaixo à esquerda,
  fixo na janela), como a moldura do app, a pedido do usuário. Movimento sutil (escolhido): entrada do topo e blocos
  que sobem ao entrar na tela com mola suave; menu com traço que desliza até a seção atual; nada se move com "reduzir
  movimento" e sem JS tudo aparece. Recursos detalhados em cinco grupos (Terminal, Claude Code, Git e código,
  Produtividade, Sistema), em múltiplos de 3 para a grade de 3 colunas.
- 2026-12-01: hierarquia das abas (escolhido pelo usuário: nas duas, com os processos do Windows). A aba guarda a mãe
  (`parent`, a que rodou `termo run/open/claude`), salva com a sessão; mãe fechada continua como nó "aba N (fechada)".
  Sessões ganham a vista "Árvore": o Gerente (aba do agente `sessoes`) primeiro, cada aba sob a que a abriu e, sob cada
  aba, os processos dela (nome, portas no tom de destaque, pid e memória em colunas de largura fixa); acima de 8
  processos mostra 5 e "+N processos". Abas sem vínculo ficam em "Sem vínculo"; sem nenhum vínculo, uma nota explica
  como surgem; sem Gerente, "Abrir o Gerente". Erro ao ler processos fica numa faixa com "Tentar de novo" e as abas
  continuam. Teclado: ↑↓, ←→ recolhe/abre, Enter vai à aba. Na lateral, a filha logo abaixo da mãe (mesma lista)
  recua 12px por nível (até 3) com um fio que sobe até a mãe; processos não entram na lateral. Encerrar processo pela
  árvore ficou de fora por ora.
  Visual da vista Árvore no jeito do File Tree do Magic UI (pedido do usuário), feito com os tokens do tema e sem instalar
  o componente (traria Radix e cores fixas): linhas compactas (24px) do tamanho do conteúdo, recuo de 20px por nível,
  fio vertical por ramo aberto que acende no hover, abrir/fechar com a altura animada, "Expandir tudo/Recolher tudo" no
  canto de baixo do painel. Diferenças: chevron em vez do ícone de pasta (aba não é pasta; o ícone continua o do modo
  da aba) e o pid e a memória na própria linha do processo, sem colunas.
- 2026-12-02: árvore também na lateral (escolhido pelo usuário: vínculo + visual da Árvore, sem processos). As abas
  que o coord abre (`termo.exe --claude`, pela instância única) não tinham mãe: o `--claude` ganhou `--parent-pty`
  (o `termo --claude` e o `nova-sessao.ps1` mandam o `TERMO_PTY` de quem chamou) e a aba nova entra logo abaixo da
  mãe, no grupo dela. Na lateral, a mãe ganha um chevron na calha à esquerda da segunda linha do cartão, alinhado
  ao fio das filhas; recolhida, as filhas e netas somem e a mãe mostra "+N" (no tom do Claude se alguma pede
  você). O ramo com a aba ativa nunca recolhe. O fio acende no hover. Recolher fica só na lateral, sem salvar.
- 2026-12-03: Claude Code ausente. "Abrir já no Claude Code" (primeiro acesso e Configurações › Geral) é um só
  componente: sem o Claude, o interruptor fica desligado e embaixo vem o comando do instalador oficial com Copiar,
  "Verificar de novo" e "Outras formas de instalar". O backend também procura em `~\.local\bin` e `%APPDATA%\npm`,
  para achar o Claude instalado com o Termo aberto (o PATH do processo é o de quando ele abriu).
- 2026-12-03: avisos na janela (pedido do usuário, com o Toast da ui-sdk, a lib de componentes do projeto, no lugar do
  sonner). Resposta imediata a uma ação: não deu para salvar a configuração (com "Tentar de novo") ou os perfis, ler as
  configurações ao abrir, copiar, instalar o comando termo. Canto inferior direito, acima da barra de status, 340px, no
  máximo 3 empilhados (a pilha abre no hover); material e sombra dos painéis suspensos e cor só no ícone pelo tom do
  tema (erro vermelho, aviso amarelo, sucesso verde, informação accent). 4 s para informação/sucesso, 8 s para
  erro/aviso; pausa com o mouse em cima; o mesmo erro atualiza o aviso em vez de empilhar. Sem atalho F6 (é dos
  programas do terminal). O sino continua com o histórico (Claude, comandos, programas). Código: `src/lib/toast.tsx`
  (`toast.*`, nunca a ui-sdk direto) e `src/lib/clipboard.ts` (`copyText`). Erro ao desenhar a interface mostra
  "Algo deu errado nesta tela" + Recarregar (`src/lib/ErrorBoundary.tsx`) em vez da janela em branco.
- 2026-12-08: card de arquivo no terminal, adaptado do card de mídia do db-messages (pedido do usuário: "parecido com o
  db, mais compacto"). Aparece ao parar o mouse 350 ms num caminho da saída (o xterm não abre espaço entre as linhas,
  então nada é inserido na saída); some 200 ms depois de o mouse sair, e fica enquanto o mouse está nele. 296px,
  material dos painéis suspensos: ícone do lucide num quadrado com o tom do tipo a 14% (PDF vermelho, planilha verde,
  documento e vídeo azul, imagem e áudio magenta, compactado e JSON amarelo, configuração ciano, código e Markdown no
  acento), nome em negrito (+ `:linha`), "tipo · tamanho · data" ("hoje às 14:03", "ontem", "12 de nov."). Ações
  compactas numa linha: Visualizar, Abrir, Pasta; a principal ganha o acento. "Baixar" do db-messages virou Abrir e
  Pasta (o arquivo já está na máquina). Abrir só aparece para o que o app padrão só mostra (lista do editor.rs);
  programas e scripts ficam com Pasta. Embaixo da linha, ou em cima sem espaço; rolar ou Esc fecha.

- 2026-12-09: centro da barra de título (como o command center do VS Code): setas voltar/avançar entre as abas
  ativadas (pulam as fechadas, desabilitadas sem para onde ir) e um campo com o projeto da aba ativa que abre a busca
  geral (Ctrl+Shift+P; sem Ctrl+K, escolhido pelo usuário). Sem botão do Claude no campo. Só aparece com a lateral
  de abas: sem ela o centro da barra é das abas.
- 2026-12-10: página de ajuda e atualizações no site (`site/public/ajuda.html`, escolhido pelo usuário: no site, não
  no app), ligada pelo menu e pelo rodapé da página inicial. Perguntas frequentes em `<details>`, atalhos principais
  em quatro grupos (os do app mudam em F1), o comando `termo` e as notas por versão. As releases do GitHub vêm sem
  notas, então o changelog é escrito à mão a partir dos commits (escolhido pelo usuário): versão nova pede uma entrada
  nova na página. 0.2.0–0.2.2 e 0.2.4 não foram publicadas; 0.2.3 aparece como a primeira e 0.2.4 entra na 0.2.5.
  Versões de novembro recolhidas; cada versão tem âncora (`#v0-9-0`). Sem revelar ao rolar: página de consulta.
- 2026-12-23: menu "Abrir com" nos links (escolhido pelo usuário: perguntar até escolher, com os navegadores
  instalados). O clique abre um menu junto ao ponteiro, no padrão dos menus de contexto: endereço no topo (host inteiro,
  o resto cortado), Painel do Termo, navegadores do registro do Windows (o padrão primeiro, marcado "padrão") e "Usar
  sempre o que eu escolher". Ctrl+clique deixa de inverter o destino e passa a sempre perguntar. Navegador que sumiu ou
  não abriu: o link vai para o padrão, com aviso. Em Configurações › Terminal, "Abrir links em" troca a chave antiga;
  quem já usava o Termo volta a ser perguntado uma vez.
- 2026-12-30: Termo como administrador (escolhido pelo usuário: selo + borda, instância à parte). Selo "Administrador"
  com escudo no começo da barra de título, nos dois layouts (só o ícone abaixo de 860px), e uma borda de 2px no amarelo do
  tema em volta da janela, por cima de tudo. O brilho da moldura fica o do tema: todo amarelo virava um marrom que
  destoava (testado e trocado pelo usuário). Amarelo e não vermelho, que é só falha. O texto do selo usa `--text`, porque o
  amarelo de alguns temas claros não tem contraste. Selo e borda não dependem do brilho (desligado, contraste
  alto ou transparência reduzida). Título da janela "Termo (administrador)" no Alt+Tab. A marca é da janela, não da aba: um
  `sudo` numa aba não muda nada. Com o UAC, o elevado abre ao lado do normal, com sessão e configurações próprias
  (a primeira abertura copia as do normal).

## Open questions

- Referências: o que levar e o que evitar do Warp e do Dia.
- O que o Termo nunca deve parecer.
- 2026-11-29: servidor na aba (escolhido pelo usuário: foco em monitorar o servidor, com a barra embaixo). Só
  comandos com cara de servidor (dev/start/serve/preview/watch, vite, next dev, tauri dev, uvicorn...) ganham a
  barra; um `curl localhost` não. A detecção lê a saída do terminal (URL localhost, "Listening on port", erros,
  EADDRINUSE) e as marcas do shell, sem varrer processos. A barra entra no lugar da linha de contexto, como a do
  Claude: ponto de estado, endereço (abre no painel; Ctrl+clique no navegador), +N endereços, tempo no ar,
  contagem de erros e avisos (leva à linha), Reiniciar e Parar com largura fixa; parando há 3 s vira "Forçar
  parada" (encerra o que o shell abriu, a aba fica). Vermelho só para falha (com erro, porta ocupada, caiu);
  "Parado" por você é cinza e some em 3 s; "Caiu" fica até o próximo comando. Estreita (< 430 px), somem o tempo
  e os rótulos dos botões, o estado fica. O cartão da aba ganha a linha "● No ar · :3000 · há 4 min". Sino só
  para caiu, primeiro erro e porta ocupada, com a aba fora de vista.
