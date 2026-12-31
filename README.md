# Termo

Terminal para Windows inspirado no Warp. Feito com Tauri 2 (backend em Rust), React, xterm.js e portable-pty.

## Requisitos

- Bun 1.3+
- Rust stable (MSVC) e as Build Tools do Visual Studio
- WebView2, que já vem no Windows 10/11 atualizado
- PowerShell 7 é opcional (`winget install Microsoft.PowerShell`). Sem ele, o app usa o Windows PowerShell 5.1

## Rodar

```powershell
bun install
bun run dev          # app em modo desenvolvimento
bun run dev:claude   # já abre na aba do Claude Code
bun run build        # instalador NSIS em src-tauri/target/release/bundle/nsis
bun run check        # typecheck, Biome e testes (bun test + cargo test)
bun run release 0.2.0  # nova versão: atualiza os arquivos, commita e cria a tag v0.2.0
```

Para conferir as funções na mão, rode `pwsh -File scripts\teste-funcionalidades.ps1` numa aba do Termo. É um roteiro interativo com cerca de 60 passos, separados nas seções `cli`, `blocos`, `saida`, `projeto`, `interface` e `claude`; a última gasta uso do Claude. Ele cria uma pasta de teste em `%TEMP%\termo-teste` e uma aba "Teste: alvo" para onde manda os comandos. Em cada passo, diz o que conferir e pergunta se funcionou (`s`/`n`/`p`/`r`/`q`). No fim, grava um relatório em Markdown. `-Secao cli,blocos` escolhe as seções, `-Lista` só lista os passos e `-Inicio N` recomeça do passo N.

O `bun run dev` usa o `src-tauri/tauri.dev.conf.json`: o ícone com o robô verde (`icons/dev`, em vez do laranja), na janela, na barra de tarefas e na bandeja, para saber qual instância é qual, e o identificador `dev.termo.app.teste`, que abre ao lado do Termo instalado (configurações, sessão e `control.json` próprios) em vez de virar uma aba dele pela instância única. O comando `termo` continua falando com o instalado.

O executável aceita `--claude`, para abrir no Claude Code, e `--cwd <pasta>` ou uma pasta solta, para abrir nela. Com o Termo já aberto, a chamada vai para ele (instância única) e vira uma aba. Para a aba do Claude também valem `--title <nome>`, `--prompt-file <arquivo>` (primeira mensagem), `--close-on-exit` (fecha a aba quando o Claude sai), `--parent-pty <id>` (a aba nova entra sob a aba desse terminal, como filha) e `-- <argumentos do claude>`; é assim que o coord abre as sessões. O comando `termo` (abaixo) repassa essas flags ao app e, de dentro de uma aba, junta o `--parent-pty` dela sozinho.

## Linha de comando: `termo`

O comando `termo` controla o Termo aberto, como o `code` do VS Code. Ele vem no instalador em `<instalação>\bin\termo.exe`; para usar em qualquer terminal, rode "Instalar o comando termo no PATH" na paleta (Ctrl+Shift+P) e abra um terminal novo. Se o Termo estiver fechado, o comando abre ele antes.

O instalador também põe "Abrir no Termo" no menu de contexto do Explorador (na pasta, no fundo dela e na unidade; no Windows 11, em "Mostrar mais opções"). Ele abre uma aba na pasta, no Termo já aberto ou num novo.

```
termo .                        aba nova nesta pasta (termo D:\projeto também)
termo open [pasta] --shell cmd aba nova com outro perfil (pwsh, cmd, git-bash, wsl:Ubuntu...)
termo split [pasta]            aba nova em tela dividida com a ativa
termo run bun dev              aba nova que roda o comando (--cwd <pasta>, --split)
termo claude [pasta] "texto"   aba do Claude Code; o texto vai como primeira mensagem
                               open/split/run/claude: --grupo "API" põe a aba no grupo com esse nome
                               (cria se faltar); sem ele, dentro do Termo, entra no grupo da aba que chamou
termo tabs [--json]            lista as abas (número, tipo, título, pasta; * = ativa)
termo title "API: testes"      dá nome à aba (sem --tab: a do próprio terminal; --clear volta ao automático)
termo nota --add "testes ok"   nota da aba (sem texto mostra; --add junta uma linha; --clear apaga)
termo send --tab 3 "git pull"  escreve na aba e tecla Enter (--no-enter só cola); --tab aceita número ou nome
                               da aba, ou o id (4a8d6771) ou o nome de recado (termo-48) da sessão do Claude
termo diff a.txt b.txt         compara dois arquivos no visualizador de diff do Termo
termo edit [--wait] <arquivo>  editor do Termo; --wait só termina quando você fecha
                               (GIT_EDITOR="termo edit --wait", para commit e rebase)
termo focus [N] / close N      traz o Termo para a frente (e ativa a aba) / fecha a aba
termo find <texto> [pasta]     varre a pasta em todos os níveis: nomes de pastas, de arquivos e conteúdo
                               (--only pastas,arquivos,conteudo / --max N / --all entra em node_modules, .git...)
termo conta [conta]           contas do Claude Code (a usada com *); com número, e-mail, nome ou pasta (conta2), troca
termo conta 2 --continuar      troca e continua a sessão do Claude desta aba numa aba nova na outra conta (--resumo-aqui: resumo da conta atual)
termo config export [arq|-]    grava as configurações (padrão: termo-config.json aqui; - mostra o JSON; --force troca)
termo config import <arq>      importa como o botão da tela (--only perfis,workflows / --keep-missing / --dry-run)
```

Como funciona: ao abrir, o app escuta em 127.0.0.1 numa porta livre e grava a porta e um token em `%APPDATA%\dev.termo.app\control.json` (`src-tauri/src/control.rs`); o cliente (`cli/`, binário de console só com std e serde_json) manda os argumentos e a pasta atual e mostra a resposta. O `find` roda no próprio cliente, sem o app. Os outros subcomandos também funcionam como `Termo.exe run ...`, pela instância única, só que sem resposta. `bun run build:cli` compila o cliente (o `tauri dev`/`build` já chama).

## Publicar uma versão

Automático: todo push no `master` passa pelo workflow `auto-release.yml`, que lê os commits desde a última tag `v*` (`bun run release --next`). `feat:` sobe a minor, `fix:` sobe o patch, `!` ou `BREAKING CHANGE` sobe a major; `docs:`, `chore:`, `test:`, `refactor:` e o resto não geram versão. Quando há versão nova, ele faz o passo 1 abaixo, envia o commit e a tag e chama o `release.yml` (passo 3). Um push por vez; o commit `chore: versão` não dispara outra rodada.

À mão:

1. `bun run release 0.2.0`: a versão fica igual em `package.json`, `Cargo.toml`, `Cargo.lock` e `tauri.conf.json`; o script commita (`chore: versão 0.2.0`) e cria a tag `v0.2.0`. Recusa se houver mudança não commitada ou se a tag já existir
2. `git push && git push origin v0.2.0`
3. O workflow `release.yml` confere se a tag bate com a versão (`bun run release --check`), roda `bun run check`, compila o instalador e cria a release com as notas geradas pelos commits. Ela é montada como rascunho e só é publicada (e marcada como Latest) no fim, com o instalador, o `.sig` e o `latest.json` já anexados: o atualizador dos usuários nunca vê uma release incompleta

Segredos do repositório: `TAURI_SIGNING_PRIVATE_KEY` (conteúdo de `~/.tauri/termo.key`) e, se a chave tiver senha, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

### Assinatura de código (SignPath)

Sem ela o Windows mostra o aviso do SmartScreen ("editor desconhecido") ao abrir o instalador. O workflow já está pronto e liga a assinatura sozinho quando a variável `SIGNPATH_ORGANIZATION_ID` existe; sem ela, a release sai como antes, sem assinatura de código.

1. Peça o plano gratuito para open source em [signpath.org](https://signpath.org) (o repositório precisa ser público e ter licença OSI, que a MIT é)
2. No SignPath: crie o projeto `termo` ligado a este repositório, com uma _artifact configuration_ que assina o `.exe` dentro do zip que o GitHub envia (`<zip-file><pe-file path="*.exe" /></zip-file>`), e a política de assinatura `release-signing`. Cadastre o GitHub como _trusted build system_
3. No GitHub (Settings → Secrets and variables → Actions): o segredo `SIGNPATH_API_TOKEN` (token de um usuário CI do SignPath, com permissão de enviar na política) e a variável `SIGNPATH_ORGANIZATION_ID`. Se o projeto ou a política tiverem outros nomes, as variáveis `SIGNPATH_PROJECT_SLUG` e `SIGNPATH_POLICY_SLUG`

Com a assinatura ligada, o instalador vai para o SignPath antes de gerar o `.sig` do atualizador (a assinatura de código muda os bytes do arquivo), e o `latest.json` sai de `scripts/updater-manifest.ts`.

#### Política de assinatura de código

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- Autores e revisores: [N7thz](https://github.com/N7thz)
- Aprovação de cada assinatura: [N7thz](https://github.com/N7thz)
- Só é assinado o instalador gerado pelo workflow `release.yml` a partir de uma tag deste repositório.

Privacidade: o Termo só envia dados pela rede quando você pede (abrir uma página no painel de navegador, rodar um comando, usar a IA) e ao procurar atualização, quando consulta as releases deste repositório no GitHub.

### Logs

O Termo grava o log em `%LOCALAPPDATA%\dev.termo.app\logs\termo.log` (até 2 MB, mais um arquivo antigo). Pânicos no Rust entram lá com o backtrace; anexe o arquivo ao relatar um problema.

## Página de apresentação

No ar em <https://n7thz.github.io/termo/> (GitHub Pages, publicado pelo GitHub Actions).

- `site/public/`: a página estática (HTML, `style.css` e `app.js`, sem build e sem Tailwind). Usa as cores dos temas Termo Escuro e Termo Claro e segue o tema do sistema
- `site/public/shots/`: prints reais do Termo. `site/public/media/`: vídeo de demonstração e capa
- `site/video/`: projeto Remotion, com componentes do [snapcn](https://github.com/shadcn-labs/snapcn) (registry do shadcn), que gera o vídeo. O print da cena do notebook fica em `site/video/public/shots/termo.png`

O botão de download busca o `Termo_<versão>_x64-setup.exe` da última release pela API do GitHub. Sem JavaScript, ou se a API falhar, ele leva à página da última release. Por isso uma release nova não exige mudar o site.

```powershell
bunx vite site/public --port 4321   # página local (ou: cd site/public && bunx vite)
cd site/video
bun install
bun run render   # gera o vídeo de novo, em site/public/media
bun run studio   # editor do Remotion
```

O workflow `.github/workflows/pages.yml` publica `site/public` a cada push na `master` que mexa em `site/public/**`. Também roda à mão (`workflow_dispatch`). O Pages já está com Source: GitHub Actions. O `site/video` fica fora do Biome (`biome.json`) porque os arquivos copiados do snapcn seguem o estilo deles.

## Estrutura

```
src/                 frontend (React + xterm.js)
  lib/ipc.ts         contrato tipado com o Rust: toda chamada ao backend passa por aqui
  lib/toast.tsx      avisos na janela (Toast da ui-sdk): `toast.error/success/info/warning`, nunca a ui-sdk direto
  lib/clipboard.ts   `copyText`: copia e avisa na janela se não deu
  lib/ErrorBoundary.tsx  erro ao desenhar a interface: tela com o erro e Recarregar, em vez da janela em branco
  lib/Skeleton.tsx   esqueleto de carregamento (linhas e barras) das listas e da aba abrindo
  lib/shell.ts       citar argumentos e montar o `cd` de cada shell (PowerShell, cmd, bash, WSL), num lugar só
  shared/            tipos e regras compartilhadas (configurações)
  App.tsx            só a composição: liga os hooks de cada área às telas e à janela
  features/boot      carga inicial: configurações, abas guardadas e o que abrir primeiro
  features/window    barra de título, diálogos, telas (carregadas sob demanda), navegação e painéis laterais
  features/tabs      abas (reducer testado), atalhos, tela dividida, abrir/fechar e o estado de cada aba
  features/terminal  TerminalView (xterm, addons, copiar/colar, vazão), com um hook por área, e o palco dos painéis
  features/context-menu  menu do botão direito do terminal e das abas
  features/cli       execução dos pedidos do comando `termo`
  features/settings  painel de configurações
  features/blocks    blocos por comando (OSC 133/633): status, duração, copiar e explicar erro
  features/blocks/dataView.ts  saída como dados (JSON, NDJSON, CSV/TSV, tabela do PowerShell) e o DataViewer (árvore/tabela)
  features/problems  painel de Problemas: leitura dos erros/avisos das ferramentas (parse.ts), lista de todas as abas (store.ts)
  features/bookmarks  marcadores na saída do terminal (Ctrl+Alt+K/J/L)
  features/input     caixa de comando com highlight, histórico e Tab
  features/ai        IA pelo `claude -p`: explicar erro e `#` linguagem natural → comando
  features/sessions  sessões do Claude Code (painel do coord) e a árvore das abas (`tree.ts`, `TabTree.tsx`)
  features/code-review  painel de revisão: diff por arquivo, comentários, envio ao Claude e histórico
  features/viewer    visualizador (Shiki e Markdown), editor do `termo edit` e tela do `termo diff`
  features/claude-bar  barra da aba do Claude: modelo, esforço, permissões, comandos, voz, remoto, anexos e uso
  features/folder-picker  menu do botão da pasta: escolher, subir, recentes e Explorador
  features/usage-battery  bateria do uso do Claude (5 h e semana)
  features/history-search  Ctrl+R: busca aproximada nos comandos da aba e no histórico do PSReadLine
  features/notifications  avisos do Windows: Claude terminou/pede permissão, comando longo
  features/scrollback  texto de cada aba guardado e devolvido ao reabrir
  features/updater   botão de versão nova na barra de título
  features/workflows  comandos salvos com `{{parâmetros}}`: formulário, escape para o PowerShell e gerenciador
  features/autocomplete  sugestão em cinza (histórico por pasta) e autocomplete de git/bun/npm/cargo/winget/docker
  features/layouts   layouts salvos (abas, grupos, divisões, pastas e comandos)
  features/broadcast  digitar em vários painéis
  features/tabs/splitTree.ts  tela dividida em árvore: dividir, fechar, retângulos, vizinho e o formato do disco
  features/theme/importScheme.ts  esquemas de outros terminais (VS Code, Windows Terminal, iTerm2, Ghostty, Alacritty, kitty)
  features/config-io  levar as configurações para outra máquina: seções, mesclar listas e pastas que faltam
  features/ports     portas em escuta: lista, quem ocupa e encerrar
  features/tasks     tarefas do `.vscode/tasks.json`: montar o comando de cada shell, menu e paleta
  features/status-items  itens próprios da barra de status e a configuração deles
site/                página de apresentação (public/) e projeto do vídeo de demonstração (video/)
scripts/release.ts   versão numa fonte só, próxima versão pelos commits e conferência da tag no workflow
scripts/updater-manifest.ts  latest.json do atualizador para o instalador assinado pelo SignPath
src-tauri/           backend (Rust)
  src/pty.rs         sessões ConPTY, saída em lotes, controle de vazão por ack
  src/shell.rs       shell, Claude Code, pasta inicial e linha de comando
  src/shells.rs      perfis de shell: detecção (pwsh, cmd, Git Bash, distros do WSL) e integração OSC por shell
  src/lib.rs         setup do app e registro dos comandos (`generate_handler!`)
  src/commands/      comandos chamados pelo frontend, um arquivo por área (pty, settings, git, review...)
  src/settings/      configurações validadas, com gravação atômica: `mod.rs` (Settings, SettingsPatch, store) e um arquivo por seção
  src/ai.rs          `claude -p` sem ferramentas, prompt pela entrada padrão
  src/usage.rs       limites do Claude e a linha de status de cada aba (modelo, esforço, contexto, custo)
  src/gitlog.rs      histórico em páginas, arquivos e diff de um commit e stashes
  src/viewer.rs      arquivos dentro do Termo: leitura, gravação do `termo edit` e `termo diff`
  src/review.rs      arquivos alterados, diff, stage e descartar (caminhos validados)
  src/coord.rs       leitura do painel do coord (127.0.0.1:4747)
  src/control.rs     controle pela linha de comando: servidor local do `termo` (abrir aba, rodar, listar, mandar texto)
  src/window.rs      várias janelas (`termo-<n>`), cada uma com abas e painel próprios
  src/node.rs        versão do Node da aba e versões do fnm/nvm-windows/Volta
  src/images.rs      imagens citadas na saída dos blocos (prévia em `data:`, só arquivos de imagem)
  src/history.rs     histórico do PSReadLine (comandos de várias linhas juntados, sem repetição)
  src/notify.rs      avisos do Windows e piscar na barra de tarefas
  features/terminal/programOsc.ts  OSC dos programas: progresso (9;4), avisos (9 e 777) e copiar (52)
  features/terminal/quickSelect.ts  seleção rápida: alvos da tela, rótulos e leitura do buffer do xterm
  features/terminal/copyMode.ts  modo de cópia: movimentos (vim e setas), seleção e rolagem
  src/hotkey.rs      atalho global que mostra/minimiza o Termo
  src/updater.rs     atualização pelas releases do GitHub (assinada; instalar é um clique)
  src/logging.rs     log em arquivo (tauri-plugin-log) e registro de pânicos com backtrace
  src/ssh.rs         hosts do ~/.ssh/config para as abas SSH (sem curingas, nomes validados)
  src/export.rs      "Salvar como" dos blocos exportados (.txt, .md, PNG)
  src/theme_import.rs  leitura do arquivo de esquema de cores escolhido para importar
  src/config_io.rs   arquivo de configurações (`termo-config.json`): exportar e ler para importar
  src/ports.rs       portas TCP em escuta (`GetExtendedTcpTable`), a aba de cada processo e encerrar; os processos de cada aba (árvore das Sessões)
  src/tasks.rs       leitura do `.vscode/tasks.json` (JSONC)
  src/status_items.rs  comando de um item da barra de status: sem janela, com tempo limite
  resources/         conpty.dll e OpenConsole.exe (ConPTY moderno, copiados ao lado do .exe)
```

## O que já tem

- Abas: Ctrl+Shift+T abre, Ctrl+Shift+W fecha, Ctrl+Tab troca, clique do meio fecha. Fechar a última aba não fecha a janela: ela fica na tela vazia, com "Nova aba" e "Claude Code"
- Aba do Claude Code: botão ✦ Claude, Ctrl+Shift+K ou a opção "Abrir o terminal já no Claude Code". O executável do Claude é procurado no PATH (`.exe`/`.cmd`, nunca o `.ps1`) e, se não estiver lá, em `~\.local\bin` e `%APPDATA%\npm` (instalado com o Termo aberto). Sem Claude instalado, as configurações mostram o comando de instalação e "Verificar de novo"; sem ele, a aba vira shell e mostra um aviso
- Ligaduras com a JetBrains Mono embutida. Ela é webfont, então o addon usa o conjunto padrão de ligaduras comuns (`=> != === <= ->` etc.)
- Imagens via Sixel (`chafa -f sixel`) e protocolo do iTerm2 (`imgcat`), com ConPTY moderno embutido
- Links: o clique abre o menu "Abrir com", com o painel do Termo e os navegadores instalados; marcando "Usar sempre o que eu escolher", os próximos vão direto. Ctrl+clique sempre pergunta, e a escolha muda em Configurações → Terminal (só http/https, validado no Rust)
- Copiar e colar pela área de transferência do sistema. Ctrl+V com imagem copiada é repassado ao Claude Code
- Controle de vazão: saídas enormes não travam a interface
- Carregamento sem pulos: listas que esperam o backend (branches, versões do Node, worktrees, revisão, diff, pastas recentes) mostram um esqueleto na forma dos itens (`lib/Skeleton.tsx`, cor do texto do tema); botões em andamento trocam o ícone por um indicador sem mudar de largura e não aceitam segundo clique. A aba nova mostra o esqueleto do prompt se o shell demorar mais de 300 ms para abrir (WSL, SSH)
- Sem shells órfãos: recarregar ou fechar a janela encerra os processos dela
- Blocos por comando: barra verde ou vermelha na margem, duração, copiar o comando ou a saída e "explicar o erro" com o Claude, que sugere a correção pronta para rodar. O bloco que falhou tem também "Corrigir" (e o menu do terminal, "Corrigir o último erro com o Claude Code"): manda o comando, o código e o fim da saída ao Claude Code pedindo a causa e a correção, numa aba do Claude da mesma pasta (abre uma ali se não houver)
- Leitura por tipo de conteúdo: os comandos anteriores ficam esmaecidos e só o último em contraste total (o mouse em cima devolve; Configurações → Terminal); em stack traces (JS/TS, Python, Rust, Java, .NET) as linhas de bibliotecas e do runtime ficam discretas para as do projeto saltarem; nos caminhos a pasta fica discreta e o nome do arquivo na cor normal (os dois em Destaques, só sobre texto sem cor do programa); programas de tela cheia (vim, htop, lazygit) rodam sem folga entre as linhas, para as caixas fecharem
- Card de arquivo: parar o mouse num caminho da saída mostra um card com ícone e tipo (PDF, Planilha, Código TS...), tamanho e data, e as ações Visualizar (no Termo: texto, código, Markdown, imagem), Abrir (app padrão, só o que não roda nada ao abrir: texto, imagem, PDF, mídia) e Pasta (com o arquivo selecionado). Caminhos de rede não são lidos
- Prévia de imagem nos blocos: se o comando ou a saída citam imagens que existem (`ls` numa pasta com PNGs, `magick a.jpg b.png`), o bloco ganha o botão com as miniaturas; o clique abre no visualizador do Windows
- Linha de contexto acima da entrada, como a do Warp: versão do Node (em projetos com `package.json`, avisando quando o `.nvmrc`/`.node-version` pede outra), pasta e branch. A versão troca pelo fnm (por aba), nvm-windows ou Volta; o Termo ativa o fnm sozinho se o $PROFILE não fizer isso
- Botão da pasta: escolher outra pasta no seletor do Windows, subir uma pasta, ir para uma pasta recente ou abrir no Explorador (a troca é um `Set-Location` no próprio shell)
- Barra da aba do Claude Code, no lugar da linha de contexto: modelo (`/model`), esforço (`/effort`), modo de permissão (o Shift+Tab do Claude), menu Comandos (os rápidos `/compact`, `/clear`, `/context`, `/usage` e `/resume`, os comandos de `commands/` da conta da aba e de `.claude/commands` do projeto, e uma seção Recentes com os 5 últimos usados), ditado por voz (`/voice hold`, `tap` ou `off`; só em contas do claude.ai), Remote Control (`/remote-control`, para continuar a sessão no celular ou no claude.ai/code; o mesmo botão desconecta), pasta, branch, contexto usado e custo da sessão. Os dados vêm da linha de status que o Claude Code manda a cada resposta, gravada por aba. O menu de esforço segue o guia de modelo e esforço: "Padrão do modelo" (`/effort auto`) no topo, o nível padrão marcado e o ícone amarelo quando o esforço está abaixo do padrão do modelo. Quando o `claude` sai e a aba continua aberta como shell, a barra some (mesmo sem o aviso de fim de sessão), e rodar `claude` de novo na aba traz ela de volta. Sem espaço, a barra quebra em mais linhas em vez de cortar botões
- Servidor na aba: comandos de servidor (`bun dev`, `vite`, `next dev`, `tauri dev`, `uvicorn`...) trocam a linha de contexto por uma barra com o estado (subindo, no ar, com erro, porta ocupada, caiu), o endereço (clique abre; Ctrl+clique escolhe o app), o tempo no ar, erros e avisos que levam à linha, Reiniciar e Parar; parando há 3 s sem sair vira "Forçar parada" (também no Reiniciar). Depois que o processo sai, a barra fica até o próximo comando: "Rodar de novo" e "Tentar de novo" rodam o comando outra vez, e "Ver erro" vai ao erro ou ao fim da saída
- Portas (botão na barra inferior ou "Portas em escuta" na paleta), como a aba Ports do VS Code: as portas TCP em escuta na máquina com o processo, o PID e a aba de que ele saiu; abrir `http://localhost:<porta>` (Ctrl+clique escolhe o app), copiar o endereço, ir para a aba e encerrar o processo (com confirmação). As do Windows ficam escondidas, e o "porta ocupada" do servidor diz quem está nela e oferece encerrar
- Anexos no Claude: o botão Anexar escolhe vários arquivos ou pastas de uma vez e os põe na mensagem como `@menção` (imagens, PDF, notebooks, código e texto; caminho relativo à pasta da sessão, entre aspas quando tem espaço)
- Branches: trocar e criar (`git switch -c`, a partir da atual) pelo botão da branch
- Larguras ajustáveis: arraste a borda da lateral das abas, do painel de revisão ou do navegador. Na lateral e na revisão, as setas do teclado também ajustam e o duplo clique volta ao padrão. A largura fica guardada
- Lateral minimizável (Ctrl+Alt+B ou o botão no topo dela): uma faixa estreita só com os ícones das abas, que continua com arrastar, grupos e o menu da aba. Ctrl+Shift+B esconde a lateral inteira
- Abas na lateral: arrastar muda a ordem (as outras abrem espaço, como no Chrome) e entra ou sai de grupos; soltar sobre o terminal divide a tela. O menu da aba tem "Dividir a tela com" para juntar duas abas já abertas. O cabeçalho de cada grupo mostra quantos Claudes dele estão trabalhando e quantos esperam você, mesmo recolhido
- Botões no canto do terminal (aparecem com a saída rolada para cima ou o mouse em cima): prompt anterior/próximo (os comandos do shell ou, com o Claude Code rodando, as mensagens enviadas a ele) e ir ao fim
- Navegação nos blocos: Ctrl+↑/↓ seleciona o bloco anterior/próximo e o destaca (Shift+↑/↓ estende para vários); com um bloco selecionado, Ctrl+C copia a saída, Ctrl+Shift+C o comando, Enter reabre o comando na linha do shell, `/` (ou Ctrl+Shift+L, ou o botão do funil) filtra a saída por texto ou regex, mostrando só as linhas que batem (a saída original não muda) e Esc sai
- Comando fixo no topo (como o sticky command header do Warp): quando a saída de um comando passa da tela, o comando que a gerou fica preso em cima do terminal, com uma barra no tom do estado (rodando, ok ou falhou), o código de saída e a duração. O clique rola de volta ao comando. Desliga em Configurações → Terminal
- Perfis de shell: o `+` tem uma seta com PowerShell 7, Windows PowerShell, cmd, Git Bash e as distros do WSL; o padrão vem de `defaultShell` (Configurações). A aba guarda o shell e a restauração reabre com ele. No WSL o bash recebe a integração por um `--rcfile` temporário (o `.bashrc` não é alterado) e a linha de contexto mostra só a pasta. O Git Bash (o `bin\bash.exe` do Git for Windows, achado pelas pastas de instalação ou pelo `git` do PATH) abre com a mesma integração, carregando antes o `/etc/profile` e o `~/.bash_profile` como um login faria; tem blocos, pasta e branch. No cmd há pasta (com o menu de trocar de pasta, que manda `cd /d`) e prompt; com o [Clink](https://chrisant996.github.io/clink/) instalado, a aba carrega um script Lua (pelo `CLINK_PATH`, que vale também quando o AutoRun do Clink já o carregou) que marca cada comando e o código de saída, e o cmd ganha os blocos (verde/vermelho, duração, Explicar e Corrigir) como o PowerShell e o bash. Sem o Clink, não há blocos no cmd. O `claude` digitado no PowerShell, no Git Bash ou no cmd recebe os hooks do Termo (no cmd por uma macro do doskey), então a aba mostra o avatar e a barra do Claude como a aba do Claude Code; um `claude` que o perfil já defina e um `--settings` próprio são respeitados (no cmd, a macro não olha os argumentos). No WSL e no SSH não há estado. A aba do Claude Code sempre usa o PowerShell
- Caixa de comando com highlight, ligada por padrão (abas de PowerShell; desliga em Configurações → Terminal); `# o que você quer fazer` + Enter vira um comando do PowerShell (não executa sozinho)
- Ctrl+R busca no histórico: lista sobreposta com busca aproximada sobre os comandos da aba e o histórico do PSReadLine; Tab alterna "só nesta pasta"; Enter põe o comando na linha, Shift+Enter roda. Nas configurações dá para devolver o Ctrl+R ao shell
- Workflows (Ctrl+Shift+R ou a paleta, com o prefixo `workflow`): comandos salvos com `{{parâmetros}}` que viram um formulário; Enter põe na linha, Ctrl+Enter roda. Os valores entram literais (escape pelo contexto de aspas do PowerShell); por isso workflow com parâmetros só roda em abas do PowerShell. Criar, editar, apagar e reordenar nas configurações, e "salvar como workflow" no bloco
- Avisos do Windows (com a janela sem foco): Claude terminou ou pede permissão, e comando que levou mais que N segundos (30 por padrão). O ícone da barra de tarefas pisca
- Atalho global (Configurações → Avisos e sistema): grava uma combinação como Alt+F12; de qualquer programa ela traz o Termo para a frente, e com ele na frente minimiza
- Barra de status embaixo da janela: numa janela estreita, quebra em duas linhas em vez de cortar itens; Buscar e o modo da aba ficam juntos à direita, e a pasta perde o começo do caminho, não o nome
- Itens próprios na barra de status (Configurações → Barra de status): rótulo, ícone, um comando do PowerShell, o intervalo, a pasta em que vale e, se quiser, o comando que o clique roda na aba. Aparece a primeira linha da saída; o comando roda sem janela, com limite de 10 s, e nunca com o Termo minimizado ou escondido. Importados de outra máquina entram desligados
- Modos do terminal com cara própria: PowerShell 7, Windows PowerShell, cmd, WSL, Git Bash e Claude Code têm ícone e tom do tema próprios na aba, na lateral, na paleta e na barra de status, e uma faixa fina no topo do terminal. A seta do `+`, o canto do botão Shell da lateral, a tela sem abas e a paleta ("Nova aba: <modo>") abrem uma aba em qualquer modo
- Imagens na entrada: colar uma imagem (print) ou arrastar arquivos para a janela põe o caminho na linha, entre aspas no formato do shell (a imagem colada vira um PNG em `%TEMP%	ermo-paste`), e mostra miniaturas acima da linha de comando (clique abre no visualizador; Enter limpa). Vale para a linha do terminal, a caixa estilo Warp e a aba do Claude Code, onde o Ctrl+V continua anexando pelo próprio Claude. Enquanto a imagem colada é salva, a faixa mostra "Colando imagem…" e, no Claude, o Enter não envia o prompt
- Imagem de fundo (como a extensão Background do VS Code): uma ou várias imagens atrás do texto do terminal ou por cima da janela, com opacidade, desfoque, ajuste e troca automática. Nas Configurações cada imagem da lista tem miniatura e um clique mostra a prévia com a opacidade, o desfoque e o ajuste escolhidos
- Configurações em tela própria, sobre o terminal: lateral com as seções (Geral, Terminal, Fonte, Imagem de fundo, Destaques, Avisos e sistema) e busca no cabeçalho (Ctrl+F, sem diferença de acento). Salva na hora; Esc limpa a busca e depois fecha
- Scripts do `package.json` na linha de contexto, como o NPM Scripts do VS Code: um clique roda `npm run`/`bun run`/`pnpm run`... com o gerenciador do projeto
- Tarefas do `.vscode/tasks.json` na linha de contexto e na paleta (prefixo `tarefa`): `shell` e `process`, `command`/`args`, `options.cwd`, `dependsOn` em sequência, `${workspaceFolder}`, `${env:...}` e as de build/teste na frente. Roda no shell da aba; o que depende do editor (`${file}`, `${input:...}`) aparece desligado, com o motivo
- Modo bandeja (Configurações → Avisos e sistema): ícone na bandeja do Windows (clique mostra/esconde; menu com nova aba, Claude Code, nova janela, verificar atualizações e sair), fechar ou minimizar a janela principal manda para a bandeja com as abas rodando, iniciar com o Windows e, nesse caso, ficar só na bandeja
- Modo leve em segundo plano (Configurações → Avisos e sistema, ligado por padrão): minimizado ou na bandeja, o WebView2 vai para o modo de pouca memória e a memória ociosa do Termo, do WebView2 e dos processos das abas (shells, Claude) volta ao Windows, de novo a cada 5 min enquanto escondido. Nada é encerrado; ao voltar, a interface volta ao normal. A opção mostra quanto o Termo usa agora
- Modo batata (Configurações → Avisos e sistema): o mínimo de memória. O WebView2 fica sempre no modo de pouca memória (e a memória ociosa volta ao Windows em segundo plano), e as abas novas guardam 1.000 linhas de histórico em vez de 10.000, usam o renderizador DOM em vez do WebGL e ficam sem imagens no terminal, ligaduras e cursor piscando.
- Reabrir as abas com o texto que tinham: o fim da saída de cada aba de shell (até 1000 linhas, com cores) é guardado a cada 10 s e volta ao reabrir, acima de um separador
- Centro da barra de título (com a lateral de abas, como no VS Code): setas que voltam e avançam entre as abas ativadas (pulam as fechadas) e um campo com o projeto da aba ativa que abre a busca geral (Ctrl+Shift+P)
- Modo administrador: aberto com "Executar como administrador", o Termo mostra o selo "Administrador" na barra de título e uma borda amarela em volta da janela. Ele abre ao lado do Termo normal, com sessão e configurações próprias em `%APPDATA%\dev.termo.app.admin` (a primeira abertura copia as configurações do normal). O comando `termo` das abas dele fala com ele; fora delas, com o normal. A porta e o token do controle não vão para o disco, para um programa comum não rodar comandos elevados
- Barra de título estreita: abaixo de 860 px os botões ficam só com o ícone (perfil, Claude, conta, uso, versão); os botões da janela nunca somem
- Atualização automática: ao abrir, procura versão nova nas releases do GitHub. O botão fixo na barra de título (também na paleta e no menu da bandeja, "Verificar atualizações") procura na hora e mostra o resultado; com versão nova, vira o botão que instala e reinicia. Para publicar, veja [Publicar uma versão](#publicar-uma-versão)
- Painéis divididos em árvore, como no Windows Terminal e no WezTerm: Ctrl+Shift+E (ou Alt+Shift+=) abre um painel novo ao lado e Alt+Shift+- embaixo, e cada painel pode ser dividido de novo (até 8 por tela). Alt+setas levam o foco ao painel vizinho, cada divisor se arrasta (duplo clique volta a 50%) e fechar um painel devolve o espaço ao vizinho. O menu da aba tem as duas divisões. A sessão salva e os layouts guardam a árvore inteira; os de antes (pares lado a lado) continuam abrindo. Várias janelas: Ctrl+Shift+N
- Bateria do uso do Claude na barra de título, com mascote em pixel art. Mostra a sessão atual (janela de 5 h); a semana aparece ao lado quando está baixa e mais apertada que a sessão. O mascote fica cansado antes da hora quando o ritmo de uso esgota a sessão antes do recomeço, a leitura com mais de 30 min fica apagada e a sessão zerada vira a contagem "volta 14:30". O clique abre um painel com as duas janelas (uso, tempo que passou, recomeço e previsão no ritmo atual) e o custo e o contexto da aba ativa. Avisos do Windows ao passar de 80% e de 95% da sessão, uma vez por janela. Aos 95%, com mais de uma conta e o Claude na aba ativa, um aviso na janela oferece continuar a sessão na próxima conta, numa aba nova. Em Configurações → Avisos e sistema: mostrar a sessão ou o limite mais apertado, a partir de quanto a semana aparece e os avisos. Os limites vêm do `statusLine` das abas do Claude; quem já tem um `statusLine` próprio continua vendo o dele, porque o Termo grava os dados e passa o mesmo JSON adiante para o seu comando
- Avatar de estado por aba do Claude (pensando, trabalhando, esperando, bloqueado, pronto), pelos hooks do Claude Code; vale também com o `claude` digitado num shell, enquanto ele roda
- Revisão de código (Ctrl+Shift+G ou clique no +N −M): arquivos alterados com o diff (palavras alteradas em destaque, linhas longas quebradas ou rolagem lateral), índice de arquivos, recolher/expandir tudo, J/K para ir de arquivo em arquivo e N/P de trecho em trecho; stage por arquivo ou de tudo, descartar, abrir no editor, comentários por linha enviados ao Claude Code e "Revisar com o Claude". No rodapé, a caixa de commit: a mensagem pode ser escrita pelo Claude (`claude -p`, a partir do diff do stage e dos últimos commits) e "Commitar" commita só o que está no stage, com os hooks do repositório
- Histórico do git no painel de revisão (como o Git Graph): commits em páginas com o grafo das branches (a atual ou todas), autor e data; clicar mostra os arquivos e o diff. Stashes: ver, aplicar e apagar (com confirmação)
- `termo diff a b` compara dois arquivos quaisquer, e `termo edit [--wait]` abre um editor simples na aba que chamou; com `--wait` serve de `GIT_EDITOR`/`EDITOR`
- Visualizador rápido: arquivos só para ler, com cores de sintaxe do tema, prévia de Markdown e de imagem e botão "Abrir no VS Code". Abre pelo clique nos caminhos da saída (Ctrl+clique vai ao VS Code) e pela busca (Ctrl+Shift+P; Ctrl+Enter vai ao VS Code)
- Sugestão enquanto digita (no editor de entrada): o resto do comando aparece em cinza, tirado dos comandos rodados naquela pasta (depois dos de qualquer pasta e do histórico do PSReadLine); → ou End aceitam tudo, Ctrl+→ uma palavra. Linhas que parecem ter senha ou token não são guardadas
- Autocomplete por comando (Tab no editor de entrada): subcomandos e flags de `git`, `bun`, `npm`, `cargo`, `winget`, `docker` e do HTTPie (`http`/`https`: métodos e flags; `httpie`), e os scripts do `package.json` da pasta depois de `bun run`/`npm run`; Tab ou ↑/↓ percorrem as opções
- Blocos para o Claude: com um ou vários blocos selecionados (Shift+↑/↓ estende a seleção), Ctrl+Enter ou o botão do balão cola comando, pasta, código de saída e saída numa aba do Claude Code, sem enviar, para você escrever a pergunta
- Exportar blocos (botão da seta ou E com blocos selecionados): copiar como Markdown (ou M direto), salvar como `.txt` ou como imagem PNG com a fonte e as cores do tema
- Aviso na aba: um comando de 10 s ou mais que termina numa aba escondida marca a aba com ✓ ou ✕ até você abri-la
- Erros clicáveis na saída: `arquivo:linha:coluna`, o `-->` do rustc, o `(linha,coluna)` do tsc e as pilhas do Node abrem no VS Code na posição certa
- Marcadores na barra de rolagem: linhas de erro e aviso, blocos que falharam e resultados da busca
- Linhas de erro e aviso, também com o programa ainda rodando (servidor de dev, build em watch): dois botões no fim da linha. Copiar leva o erro e as linhas recuadas logo abaixo (stack trace, contexto do compilador). ⓘ abre um painel na lateral do terminal com a mensagem, o código (TS2322, E0308, ENOENT, ERR_*...), uma dica para os códigos mais comuns de sistema e do Node, os arquivos citados (os do projeto separados das dependências; clique abre no Termo, Ctrl+clique no VS Code), "Explicar com o Claude" (a resposta aparece no painel) e Pesquisar na web, sem os caminhos de arquivo
- Painel de Problemas (Ctrl+Shift+M, o botão com os contadores de erros e avisos na barra inferior, ou a paleta), como o do VS Code: quando um comando termina, os erros e avisos da saída entram numa lista agrupada por arquivo, de todas as abas. Entende tsc, rustc/cargo, ESLint (stylish e unix), Biome, gcc/clang, go, pilhas do Python e do Node. O clique abre no VS Code na linha; os botões levam à linha na saída (destacada) e mandam o problema, ou todos os erros, ao Claude Code da pasta. Rodar o mesmo comando de novo troca os problemas dele, e o comando que passa sem problemas limpa os dele. Por enquanto só lê comandos que terminam (o modo watch não entra)
- Marcadores na saída (como a extensão Bookmarks): Ctrl+Alt+K marca ou desmarca a linha (a selecionada, a que está sob o mouse ou a última da saída), Ctrl+Alt+J/L pula para a anterior/próxima. A linha marcada fica tingida, com um traço na borda e uma marca na régua; também pelo menu do botão direito ("Marcar ou desmarcar esta linha", "Limpar os marcadores") e pela paleta
- Saída como dados: quando a saída de um comando é JSON, JSON por linha, CSV/TSV ou uma tabela do PowerShell (Format-Table), o bloco ganha o botão JSON ou Tabela. A árvore JSON segue o visualizador Lumi: guias de indentação e colchetes com a cor do nível (tons do tema), chaves entre aspas, prévia do nó recolhido (`{ 8 chaves }`), resumo no topo (tipo, itens, tamanho), busca destacada com o número de resultados, profundidade (1–4 e ∞), chaves em A→Z, JSON formatado em texto, esconder por tipo (str, num, bool, null, `{ }`, `[ ]`), "copiar" em cada linha (o nó copia o trecho em JSON) e o caminho da linha sob o mouse no rodapé. O clique copia o valor (Ctrl+clique copia o caminho no formato do jq, como `.items[3].name`). Quando a saída é JSON, a árvore abre sozinha ao fim do comando, encaixada à direita e sem pegar o foco: dá para continuar digitando no terminal ao lado, o clique nela a usa, o botão de expandir ocupa o terminal inteiro e o próximo comando a fecha (aberta pelo botão do bloco, ocupa o terminal e fica até o Esc); numa aba ou painel escondido fica só o botão. Desliga em Configurações → Terminal ("Abrir JSON na árvore sozinho") A tabela ordena pela coluna (números como números), filtra e copia como CSV; uma lista de objetos em JSON alterna entre árvore e tabela. Respostas HTTP com cabeçalhos (`http`/`https` do [HTTPie](https://httpie.io/cli), `curl -i`) são separadas: o status aparece colorido (2xx, 3xx, 4xx, 5xx), os cabeçalhos ganham uma aba própria e o corpo passa pela mesma detecção; com `http -v`, `--all` ou o `100 Continue` do curl vale a última resposta, e um corpo que não é dado (HTML, vazio) mostra só os cabeçalhos
- Layouts salvos: guarde as abas, grupos, divisões, pastas e um comando inicial por aba do perfil e abra tudo com um clique, pela seta do + ou pela paleta
- Digitar em vários painéis (Ctrl+Alt+I): o que você digita na aba vai também para as outras abas de shell do grupo, ou para o par da tela dividida, com indicação nas abas
- Abas SSH: os hosts do `~/.ssh/config` aparecem na seta do +, e abrem uma aba rodando `ssh <host>`, com cor própria
- Zoom do painel (Ctrl+Shift+Enter): maximiza o painel atual da tela dividida sem desfazer a divisão; o mesmo atalho volta
- Sessões do Claude Code (Ctrl+Shift+A ou o indicador na barra de título, com quantas estão trabalhando e esperando você): um cartão por aba com Claude, com estado (trabalhando, esperando você, terminou), projeto, "ativa há X", tarefa, plano e os selos pronto · testes · na tela · commit. Testes e "na tela" vêm da última resposta da sessão (a frase fica no tooltip; um clique corrige à mão) e o commit cruza o git da pasta com os arquivos que a sessão editou. "Pede atenção" no topo: esperando você, arquivo sem commit em comum com outra aba, pronta sem ver na tela ou sem testes. Cada cartão tem Ir para a aba, Ver conversa (último pedido e última resposta) e Mandar recado, que vai pelo Gerente. Embaixo ficam as sessões sem aba no Termo (segundo plano, outras janelas), com modelo e esforço, plano com as etapas, arquivos em edição e reservas (esquecer/liberar), abrir numa aba (`claude attach` ou `claude --resume`), e o histórico, lidos do painel do coord
- Árvore das abas (Sessões → Árvore): o Gerente no topo, cada aba sob a que a abriu (`termo run/open/claude` rodado de dentro dela) e, sob cada aba, os processos do Windows que rodam nela, com porta, pid e memória. No jeito de um file tree: ramos que recolhem com animação, fio-guia por nível, "Expandir tudo"/"Recolher tudo" e setas do teclado; o clique leva à aba. A mãe fica guardada com a sessão, e uma mãe fechada continua como "aba N (fechada)". Na lateral, a aba filha logo abaixo da mãe fica recuada, com um fio até ela que acende no hover; o chevron da mãe recolhe filhas e netas, e a mãe recolhida mostra "+N" (no tom do Claude se alguma espera você). As sessões que o coord abre também entram sob a aba que as pediu
- Gerente de sessões: o botão Gerente da página Sessões abre (ou traz para a frente) a aba "skynet", do Claude com o agente `sessoes` (`~/.claude/agents/sessoes.md`), que faz o recap das sessões, aponta conflitos entre elas e manda recados com o SendMessage
- Links de sessão: no terminal, "aba 6", o id curto de uma sessão (`4a8d6771`) e o nome de recado (`termo-48`) viram links que levam à aba com um clique; uma sessão viva sem aba neste Termo fica sem sublinhado, com a explicação ao parar o mouse
- Nome nas abas: duplo clique na lateral ou "Renomear aba…" no menu; o Claude da aba também muda o nome com `termo title` para mostrar o que está fazendo (o Termo avisa o Claude disso ao abrir a sessão). O nome vale sobre o título automático, fica guardado com a sessão, aparece no `termo tabs` e serve de referência no `--tab` do `send`, `focus` e `close`
- Papéis para o Claude: os agentes de `.claude/agents` do projeto da aba ativa e de `~/.claude/agents` aparecem na seta do + como "Claude como <nome>" (com a descrição), e abrem uma aba com `claude --agent <nome>`, que usa as instruções e o modelo do agente. O do projeto vale sobre o de mesmo nome do usuário. Cada perfil também pode ter um agente padrão (no editor do perfil, clicando no nome dele no topo da lateral): toda aba do Claude Code aberta nesse perfil começa com `claude --agent <nome>`
- Abas agrupadas por assunto: o botão de pastas no topo da lateral junta as abas soltas do perfil em grupos pelo projeto (a raiz do repositório git, senão a pasta), reaproveitando um grupo de mesmo nome e criando grupo novo só com 2 ou mais abas. As abas que o Claude abre com `termo run/open/claude` entram ao lado e no grupo da aba dele, e o Termo pede ao Claude que use `--grupo "<assunto>"` para separar por assunto
- Claude Code numa cópia isolada (seta do + ou paleta): cria um `git worktree` na branch `termo/<tarefa>`, numa pasta ao lado do projeto (`<repo>.worktrees/<tarefa>`), e abre o Claude nela. A janela lista as cópias com commits e alterações pendentes, abre Claude ou shell nelas, junta na branch da pasta principal (merge, recusado com alterações não commitadas; conflito desfaz o merge) ou descarta (cópia, branch e commits), fechando antes as abas que estão dentro da cópia
- Avisos na janela: resposta imediata a uma ação, no canto inferior direito, acima da barra de status. Não deu para salvar a configuração (com "Tentar de novo") ou os perfis, ler as configurações ao abrir, copiar, instalar o comando `termo`. Erro e aviso ficam 8 s, informação e sucesso 4 s; o mouse em cima pausa, e o mesmo erro atualiza o aviso em vez de empilhar. O histórico continua na central de avisos
- Central de avisos (sino na barra de título ou Ctrl+Shift+O, com as não lidas): histórico do Claude terminou ou pede permissão (pedidos pendentes no topo, até o Claude voltar a trabalhar), comandos longos que terminaram ou falharam (repetidos viram "×3") e sessões do coord que concluíram o plano. Agrupado por dia, até 200 avisos, guardado entre aberturas; clicar marca como lido e leva à aba ou à tela de Sessões. Os avisos do Windows continuam só com a janela sem foco
- Nota por aba: o Claude da aba registra progresso e decisões com `termo nota` (o contexto do Termo ensina a usar), a última linha aparece na lateral abaixo do nome e a nota inteira no tooltip; "Nota da aba…" no menu da aba lê e edita. Fica guardada com a sessão
- Conta do Claude: cada pasta de configuração do Claude Code (`~/.claude` e as `~/.claude-*`, usadas com `CLAUDE_CONFIG_DIR`) é uma conta. A barra de título mostra um ponto com a cor da conta e o primeiro nome: a do Claude da aba ativa, ou a escolhida quando a aba não tem Claude. Quando o Claude da aba roda numa conta diferente da escolhida, aparece um anel com a cor da escolhida. O clique lista as contas com o e-mail e troca a conta, e `termo conta 2` faz o mesmo pelo terminal. A troca vale para o próximo `claude` aberto em qualquer aba (PowerShell e Git Bash), sem reabrir nada. Um `CLAUDE_CONFIG_DIR` que você mesmo põe (uma função `claude2` no perfil) continua valendo. Com o Claude na aba, o menu também oferece **Continuar esta sessão em…** outra conta: abre uma aba nova do Claude na conta nova, na mesma pasta, com uma primeira mensagem que aponta para o histórico da sessão (`.jsonl`) e pede para resumir e seguir. Funciona mesmo com a conta antiga sem limite. Na opção "com resumo desta conta", o Claude da aba escreve o resumo antes, e ele vai inteiro na mensagem; se não vier em 3 minutos, a conta nova lê o histórico. A mensagem também vai para a área de transferência. Pelo terminal: `termo conta 2 --continuar [--resumo-aqui]`. Com mais de uma conta, "Agrupar abas por projeto" põe o Claude de cada conta num grupo próprio (`termo · Ana`, `termo · Bia`)
- Levar as configurações para outra máquina (Configurações → Outra máquina): **Exportar…** grava um `termo-config.json` com tema, fonte, terminal, fundo, destaques, perfis, workflows, layouts, avisos e sistema. **Importar…** lê esse arquivo (ou o `settings.json` de outra instalação), mostra o que muda em cada seção e aplica só as que você deixar ligadas. Perfis, workflows e layouts se juntam aos seus (os de mesmo nome são substituídos, nada é apagado), e as pastas e imagens que não existem na máquina nova ficam de fora, se você quiser. Não leva as abas abertas nem o histórico. Pela linha de comando: `termo config export` e `termo config import termo-config.json` (bom para montar uma máquina nova por script)
- Gatilhos (como os Triggers do iTerm2): cada regra própria dos Destaques (regex + cor) pode ligar o sino, que transforma a linha em aviso na central (e no Windows, com a janela sem foco), e a bandeira, que marca a aba escondida até você abri-la. Ex.: `ready on` com o sino avisa quando o servidor de desenvolvimento subiu. Valem só para a saída nova do processo (não para o texto restaurado), no máximo um disparo por regra a cada 5 s por aba
- Seleção rápida (Ctrl+Shift+Espaço, como o Quick Select do WezTerm; também na paleta e no menu do botão direito): URLs, caminhos (com `:linha:coluna`), hashes do git, UUIDs, IPs com porta e números longos da tela ganham um rótulo de uma ou duas letras. Digitar o rótulo copia; com Shift, põe o texto na linha de comando. O mesmo texto repetido tem o mesmo rótulo, e a saída mais recente ganha os rótulos da fileira do meio do teclado
- Modo de cópia (Ctrl+Shift+X, como o Copy Mode do WezTerm e o mark mode do Windows Terminal; também na paleta e no menu do botão direito): um cursor próprio anda pela saída e pelo histórico de rolagem com as setas ou `h j k l`, `w b e` por palavra, `0 ^ $` na linha, `g G` no topo e no fim, PageUp/PageDown e Ctrl+U/D. `v` (ou Espaço) começa a seleção, `V` seleciona linhas inteiras, `o` troca a ponta e `y` ou Enter copiam. Esc desfaz a seleção e, sem ela, sai
- Atalhos configuráveis (F1, ou Atalhos de teclado nas Configurações): clique na combinação de um atalho do app e aperte a nova; Backspace deixa sem atalho, Esc cancela e a seta circular volta ao padrão. Usar a combinação de outra ação tira dela (com aviso); as do terminal (Copiar, Colar, Buscar, seleção rápida, modo de cópia) não mudam e não podem ser tomadas. As dicas nos menus, na paleta e nos tooltips mostram o atalho trocado, e os atalhos vão junto ao exportar as configurações (seção Atalhos de teclado)
- Importar temas de outros terminais (Temas → Importar…): esquemas do Windows Terminal (um JSON, uma lista ou o `settings.json` inteiro), iTerm2 (`.itermcolors`), Ghostty, Alacritty (TOML) e kitty, além de temas do VS Code (o `.json` do tema; as cores de terminal que ele não define vêm do padrão do VS Code). A interface é gerada a partir das cores do terminal, como nos temas do TerminalSplash; os importados aparecem no grupo Importados, podem ser apagados (no rodapé, com o tema em foco) e vão junto ao exportar as configurações
- Progresso dos programas (OSC 9;4, como no Windows Terminal): quando o `winget`, o `cargo` ou um script mandam o progresso, a aba ganha um anel (cheio até o valor, girando sem valor, vermelho no erro, amarelo pausado) e o ícone do Termo na barra de tarefas mostra a barra da aba ativa
- Programas podem copiar para a área de transferência pelo OSC 52 (tmux, nvim, sessões SSH), até ~1 MB de texto. Só vale para a aba ativa com a janela em foco, e o terminal avisa "Programa copiou…"; ler a área de transferência nunca é permitido. Desliga em Configurações → Terminal
- Avisos mandados pelos programas (OSC 9 e OSC 777, ex.: `printf '\e]9;build pronto\a'`): entram na central de avisos e, com a janela sem foco, viram aviso do Windows. No máximo um a cada 3 s por aba; desliga em Configurações → Terminal
- Painel sem foco mais apagado na tela dividida, e contraste mínimo do texto (Leve, Forte/WCAG AA, Máximo/WCAG AAA) para cores de programa ou de tema que somem contra o fundo

## Roadmap

0. ~~Infraestrutura: Tauri, contrato de IPC, vazão, Biome, testes, CI, instalador~~
1. ~~Blocos por comando: integração OSC 133/633 com o PowerShell, cards com status, duração e copiar~~
2. ~~Editor de entrada com highlight e autocomplete~~
3. ~~Highlights na saída (caminhos, erros), temas e prévia de imagem nos blocos~~
4. ~~IA: linguagem natural vira comando, botão "explicar erro"~~
5. ~~Painéis divididos e várias janelas~~

6. ~~Próximas ideias: sugestão enquanto digita, autocomplete por comando, blocos para o Claude, layouts, digitar em vários painéis, SSH, avisos, zoom do painel e exportar blocos~~

## Licença

[MIT](LICENSE)
