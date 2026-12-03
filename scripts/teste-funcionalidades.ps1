<#
.SYNOPSIS
  Roteiro de teste manual do Termo: abre abas, roda comandos e pergunta, a cada passo, se você viu a função funcionando.

.DESCRIPTION
  Rode numa aba do PowerShell 7 DENTRO do Termo:

      pwsh -File scripts\teste-funcionalidades.ps1               # tudo
      pwsh -File scripts\teste-funcionalidades.ps1 -Secao cli,blocos
      pwsh -File scripts\teste-funcionalidades.ps1 -Lista        # só lista os passos
      pwsh -File scripts\teste-funcionalidades.ps1 -Inicio 20    # recomeça do passo 20

  Seções: cli, blocos, saida, projeto, interface, claude (a última gasta uso do Claude).

  O script cria uma pasta de teste em %TEMP%\termo-teste (arquivos, JSON, CSV, PNG, repositório git,
  package.json, tasks.json) e uma aba "Teste: alvo" no grupo "Teste Termo", para onde manda os comandos
  com `termo send`: assim os blocos, a linha de contexto e as barras aparecem numa aba de verdade.

  Em cada passo: [s] funcionou  [n] não funcionou (pede um comentário)  [p] pular  [r] repetir  [q] sair.
  No fim, grava um relatório em Markdown na pasta de teste e resume na nota desta aba.
#>
[CmdletBinding()]
param(
    [ValidateSet('cli', 'blocos', 'saida', 'projeto', 'interface', 'claude')]
    [string[]]$Secao = @('cli', 'blocos', 'saida', 'projeto', 'interface', 'claude'),
    [int]$Inicio = 1,
    [switch]$Lista
)

$ErrorActionPreference = 'Stop'
$esc = [char]27
$bel = [char]7

# ---------------------------------------------------------------- pré-requisitos

if (-not (Get-Command termo -ErrorAction SilentlyContinue)) {
    Write-Host 'O comando `termo` não está no PATH. Instale o Termo ou rode de dentro dele.' -ForegroundColor Red
    exit 1
}
$dentroDoTermo = $env:TERM_PROGRAM -eq 'termo' -and $env:TERMO_PTY
if (-not $dentroDoTermo -and -not $Lista) {
    Write-Host 'Aviso: este terminal não parece ser uma aba do Termo (TERMO_PTY vazio). Vários passos dependem disso.' -ForegroundColor Yellow
}
$minhaAba = $env:TERMO_PTY
$temGit = [bool](Get-Command git -ErrorAction SilentlyContinue)
$temBun = [bool](Get-Command bun -ErrorAction SilentlyContinue)

# ---------------------------------------------------------------- pasta de teste

$pasta = Join-Path $env:TEMP 'termo-teste'
$grupo = 'Teste Termo'
$nomeAlvo = 'Teste: alvo'
$porta = 5799

function New-Fixtures {
    if (Test-Path $pasta) { Remove-Item $pasta -Recurse -Force }
    New-Item -ItemType Directory -Force $pasta | Out-Null
    New-Item -ItemType Directory -Force (Join-Path $pasta '.vscode') | Out-Null
    New-Item -ItemType Directory -Force (Join-Path $pasta 'src') | Out-Null

    Set-Content (Join-Path $pasta 'a.txt') "linha 1`nlinha 2`nlinha três`nlinha 4"
    Set-Content (Join-Path $pasta 'b.txt') "linha 1`nlinha dois`nlinha três`nlinha 4`nlinha nova"
    Set-Content (Join-Path $pasta 'editar.txt') 'Apague esta linha, escreva qualquer coisa, salve e feche o editor.'
    Set-Content (Join-Path $pasta 'LEIAME.md') "# Leia-me de teste`n`nTexto com **negrito** e a palavra agulha.`n`n- item 1`n- item 2"
    Set-Content (Join-Path $pasta 'src\agulha-no-nome.ts') "export const x: number = 'texto' // agulha no conteúdo"

    @{
        nome    = 'Termo'
        versao  = '0.0.0-teste'
        ok      = $true
        nada    = $null
        itens   = @(
            @{ id = 1; nome = 'abas'; tags = @('lateral', 'grupos') },
            @{ id = 2; nome = 'blocos'; tags = @('verde', 'vermelho') },
            @{ id = 3; nome = 'json'; tags = @('árvore', 'tabela') }
        )
        config  = @{ tema = 'escuro'; fonte = @{ nome = 'JetBrains Mono'; tamanho = 14 } }
    } | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $pasta 'dados.json')

    "nome,linguagem,estrelas`ntermo,rust,120`ncoord,javascript,45`nlumi,typescript,9`nwarp,rust,21000" |
        Set-Content (Join-Path $pasta 'dados.csv')

    # PNG 16x16 laranja
    $png = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR42mN4FqVBEmIY1TCqYfhqAAAhaGgQjjUPFwAAAABJRU5ErkJggg=='
    [IO.File]::WriteAllBytes((Join-Path $pasta 'imagem.png'), [Convert]::FromBase64String($png))
    [IO.File]::WriteAllBytes((Join-Path $pasta 'outra.png'), [Convert]::FromBase64String($png))

    # Saída no formato do tsc e do rustc, terminando com erro: vai para o painel de Problemas
    $ts = (Join-Path $pasta 'src\agulha-no-nome.ts')
    Set-Content (Join-Path $pasta 'falha.ps1') @"
Write-Output "${ts}:1:26 - error TS2322: Type 'string' is not assignable to type 'number'."
Write-Output "${ts}(1,14): warning TS6133: 'x' is declared but its value is never read."
Write-Output 'Found 1 error.'
exit 2
"@

    # Servidor de desenvolvimento (barra de servidor, portas, gatilhos)
    @{
        name    = 'termo-teste'
        private = $true
        scripts = @{
            dev   = "bun -e `"Bun.serve({port:$porta,fetch(){return new Response('ok do termo')}});console.log('ready on http://localhost:$porta')`""
            ola   = 'bun -e "console.log(''olá do script do package.json'')"'
            falha = 'bun -e "process.exit(1)"'
        }
    } | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $pasta 'package.json')
    Set-Content (Join-Path $pasta '.nvmrc') '18'

    @{
        version = '2.0.0'
        tasks   = @(
            @{ label = 'tarefa: dizer oi'; type = 'shell'; command = 'Write-Host "oi da tarefa do VS Code"'; group = 'build' },
            @{ label = 'tarefa: precisa do editor'; type = 'shell'; command = 'echo ${file}' }
        )
    } | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $pasta '.vscode\tasks.json')

    if ($temGit) {
        Push-Location $pasta
        try {
            git init -q -b main 2>$null
            git -c user.name=teste -c user.email=teste@exemplo.invalid add -A 2>$null
            git -c user.name=teste -c user.email=teste@exemplo.invalid commit -q -m 'primeiro commit de teste' 2>$null
            Add-Content (Join-Path $pasta 'a.txt') 'linha adicionada depois do commit'
            Set-Content (Join-Path $pasta 'novo.txt') 'arquivo novo, fora do git'
        } finally { Pop-Location }
    }
}

# ---------------------------------------------------------------- ajudantes

function Get-Abas { termo tabs --json | ConvertFrom-Json }

function Find-Aba([string]$nome) { Get-Abas | Where-Object { $_.label -eq $nome } | Select-Object -First 1 }

function Open-Alvo {
    $existente = Find-Aba $nomeAlvo
    if ($existente) { return $existente.key }
    $antes = @(Get-Abas | ForEach-Object key)
    termo open $pasta --grupo $grupo | Out-Null
    $nova = $null
    foreach ($i in 1..30) {
        Start-Sleep -Milliseconds 300
        $nova = Get-Abas | Where-Object { $antes -notcontains $_.key } | Select-Object -First 1
        if ($nova) { break }
    }
    if (-not $nova) { throw 'A aba de teste não apareceu em `termo tabs`.' }
    termo title --tab $nova.key $nomeAlvo | Out-Null
    Start-Sleep -Seconds 2   # o shell sobe
    return $nova.key
}

function Send-Alvo([string]$comando, [switch]$Focar) {
    $k = Open-Alvo
    if ($Focar) { termo focus $k | Out-Null; Start-Sleep -Milliseconds 400 }
    termo send --tab $k $comando | Out-Null
}

function Back-Aqui { if ($minhaAba) { termo focus $minhaAba | Out-Null } }

$passos = [System.Collections.Generic.List[object]]::new()
function Passo([string]$sec, [string]$nome, [string]$veja, [scriptblock]$acao = $null, [string]$requer = '') {
    $passos.Add([pscustomobject]@{ Secao = $sec; Nome = $nome; Veja = $veja; Acao = $acao; Requer = $requer })
}

# ================================================================ PASSOS

# ---------------- cli
Passo cli 'termo --version' 'A versão do Termo aparece aqui embaixo.' { termo --version }
Passo cli 'termo title' 'O nome desta aba na lateral virou "Teste do Termo".' { termo title 'Teste do Termo' }
Passo cli 'termo nota' 'Abaixo do nome desta aba, na lateral, aparece "passo 3: nota funcionando" (o tooltip mostra a nota inteira).' {
    termo nota 'Roteiro de teste do Termo'
    termo nota --add 'passo 3: nota funcionando'
    termo nota
}
Passo cli 'termo tabs' 'A lista aparece aqui com número, tipo, nome e pasta, e esta aba está como "Teste do Termo".' { termo tabs }
Passo cli 'termo open --grupo' 'Abriu uma aba de shell na pasta de teste, chamada "Teste: alvo", dentro do grupo "Teste Termo", logo abaixo desta (recuada, com o fio até esta aba).' {
    $k = Open-Alvo; Back-Aqui; Write-Host "aba de teste: $k"
}
Passo cli 'termo send' 'Na aba "Teste: alvo" apareceu e rodou: Write-Host ''chegou pelo termo send''. (Vá até ela para ver e volte aqui.)' {
    Send-Alvo "Write-Host 'chegou pelo termo send'"
}
Passo cli 'termo focus' 'O Termo veio para a frente e ativou a aba "Teste: alvo"; 2 s depois voltou para esta.' {
    termo focus (Open-Alvo); Start-Sleep -Seconds 2; Back-Aqui
}
Passo cli 'termo run' 'Abriu uma aba nova no grupo "Teste Termo" rodando ping localhost; ela fecha sozinha ou fica com o fim da saída.' {
    termo run --grupo $grupo --cwd $pasta ping -n 4 localhost
}
Passo cli 'termo split' 'A tela desta aba se dividiu com um shell novo na pasta de teste. (Feche o painel novo depois, com Ctrl+Shift+W ou exit.)' {
    termo split $pasta
}
Passo cli 'termo diff' 'Abriu o visualizador de diff entre a.txt e b.txt: "linha 2"→"linha dois" e "linha nova" no fim.' {
    termo diff (Join-Path $pasta 'a.txt') (Join-Path $pasta 'b.txt')
}
Passo cli 'termo edit --wait' 'Abriu o editor do Termo com editar.txt. Mude o texto, salve e feche: só então o script continua e mostra o conteúdo novo.' {
    $f = Join-Path $pasta 'editar.txt'
    termo edit --wait $f
    Write-Host '--- conteúdo depois de fechar:'; Get-Content $f
}
Passo cli 'termo find' 'Aparece "Arquivos (1)" com src/agulha-no-nome.ts e "Conteúdo" com as linhas que citam agulha (LEIAME.md, o .ts e o falha.ps1).' {
    termo find agulha $pasta
}
Passo cli 'termo config export / import --dry-run' 'Aparece o JSON das configurações (início) e depois o resumo do que o import mudaria — sem mudar nada.' {
    $cfg = Join-Path $pasta 'termo-config.json'
    termo config export $cfg --force
    Get-Content $cfg -TotalCount 15
    Write-Host '...'
    termo config import $cfg --dry-run
}

# ---------------- blocos (na aba alvo)
Passo blocos 'Bloco verde e vermelho' 'Na aba "Teste: alvo": um bloco com barra verde (Write-Host) e outro com barra vermelha (exit 3), cada um com a duração. O vermelho tem "Explicar" e "Corrigir".' {
    Send-Alvo "Write-Host 'comando que dá certo'" -Focar
    Start-Sleep -Milliseconds 800
    Send-Alvo 'cmd /c "echo comando que falha & exit 3"'
}
Passo blocos 'Comando fixo no topo' 'Rodou 1..400. Com a saída maior que a tela, o comando fica preso no topo do terminal, com o estado e a duração; clicar nele rola de volta.' {
    Send-Alvo '1..400 | ForEach-Object { "linha $_ de uma saída comprida" }' -Focar
}
Passo blocos 'Navegação e filtro nos blocos' 'Na aba alvo: Ctrl+↑/↓ seleciona blocos; com o bloco das 400 linhas selecionado, aperte / e digite "linha 3.7" — só as linhas que batem aparecem. Esc sai. Ctrl+C copia a saída, Ctrl+Shift+C o comando.' {
    termo focus (Open-Alvo)
}
Passo blocos 'Exportar blocos' 'Com um bloco selecionado, aperte E (ou o botão da seta): copiar como Markdown, salvar .txt e salvar como PNG.' { termo focus (Open-Alvo) }
Passo blocos 'Salvar como workflow' 'No menu do bloco verde, "salvar como workflow"; depois Ctrl+Shift+R mostra o workflow salvo.' { termo focus (Open-Alvo) }
Passo blocos 'Aviso na aba escondida' 'Mandou Start-Sleep 11 para a aba alvo e voltou para cá. Quando terminar (~11 s), a aba alvo fica marcada com ✓ até você abri-la; "Teste: alvo" na central de avisos (Ctrl+Shift+O) se a janela estava sem foco.' {
    Send-Alvo 'Start-Sleep 11; Write-Host fim'
    Back-Aqui
    Write-Host 'Espere uns 12 s olhando a aba "Teste: alvo" na lateral.'
}
Passo blocos 'Prévia de imagem no bloco' 'Rodou Get-ChildItem *.png: o bloco ganha o botão com as miniaturas; o clique abre no visualizador do Windows.' {
    Send-Alvo 'Get-ChildItem *.png' -Focar
}
Passo blocos 'Erros clicáveis e painel de Problemas' 'Rodou falha.ps1 (saída no formato do tsc, código 2). O caminho:linha:coluna é clicável (abre no VS Code na linha), a régua mostra marcadores de erro, e Ctrl+Shift+M abre Problemas com 1 erro e 1 aviso agrupados no arquivo .ts.' {
    Send-Alvo 'pwsh -NoProfile -File .\falha.ps1' -Focar
}

# ---------------- saida (protocolos e dados)
Passo saida 'JSON vira árvore' 'Rodou Get-Content dados.json: a árvore JSON abre sozinha à direita (guias coloridas, busca, profundidade). Ctrl+clique num valor copia o caminho no formato do jq.' {
    Send-Alvo 'Get-Content dados.json' -Focar
}
Passo saida 'CSV e Format-Table viram tabela' 'Dois blocos com o botão Tabela: o CSV (ordene por "estrelas" — números como números) e o Format-Table de processos.' {
    Send-Alvo 'Get-Content dados.csv' -Focar
    Start-Sleep -Milliseconds 800
    Send-Alvo 'Get-Process | Sort-Object WS -Descending | Select-Object -First 6 Name, Id, WS | Format-Table'
}
Passo saida 'Links e caminhos' 'Na saída: o link https://example.com abre no navegador; o caminho LEIAME.md abre no visualizador rápido com a prévia do Markdown (Ctrl+clique vai ao VS Code).' {
    Send-Alvo "Write-Host 'link: https://example.com  arquivo: $(Join-Path $pasta 'LEIAME.md')'" -Focar
}
Passo saida 'Links de sessão' 'O texto "aba 1" impresso aqui vira link (sublinhado) que leva à aba 1.' {
    Write-Host 'Clique aqui: aba 1'
}
Passo saida 'Aviso pelo programa (OSC 9)' 'Entrou "Aviso do roteiro de teste" na central de avisos (sino / Ctrl+Shift+O). Com a janela sem foco vira aviso do Windows.' {
    Write-Host "$esc]9;Aviso do roteiro de teste$bel" -NoNewline; Write-Host
}
Passo saida 'Progresso (OSC 9;4)' 'Esta aba ganhou um anel de progresso enchendo até 100% (e a barra no ícone da barra de tarefas); depois um anel vermelho de erro por 2 s, e some.' {
    foreach ($p in 0..20) { Write-Host "$esc]9;4;1;$($p*5)$bel" -NoNewline; Write-Host "`rprogresso $($p*5)% " -NoNewline; Start-Sleep -Milliseconds 150 }
    Write-Host "$esc]9;4;2;100$bel" -NoNewline; Start-Sleep -Seconds 2
    Write-Host "$esc]9;4;0;0$bel" -NoNewline; Write-Host
}
Passo saida 'Copiar pelo programa (OSC 52)' 'Apareceu "Programa copiou…". Cole em qualquer lugar (Ctrl+V): o texto é "copiado pelo OSC 52 do teste".' {
    $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('copiado pelo OSC 52 do teste'))
    Write-Host "$esc]52;c;$b64$bel" -NoNewline; Write-Host
}
Passo saida 'Cores, ligaduras e Unicode' 'Cores ANSI corretas, ligaduras em => != === <= -> e acentos/emoji/caixas sem quebrar o alinhamento.' {
    foreach ($c in 31..36) { Write-Host "$esc[${c}m cor $c $esc[1mnegrito$esc[0m" }
    Write-Host '=> != === <= -> >= ::  |>  <!-- -->'
    Write-Host 'ação, coração, pão — ✓ ✕ ★ ┌─┬─┐ │é│ã│ └─┴─┘'
}
Passo saida 'Seleção rápida' 'Rodou uma saída com URL, hash, UUID e IP:porta. Ctrl+Shift+Espaço põe rótulos de letras neles; digite o rótulo para copiar (Shift+rótulo põe na linha).' {
    Write-Host "url https://termo.dev/teste  hash 96c4559a1b2c  uuid $([guid]::NewGuid())  ip 127.0.0.1:$porta"
}
Passo saida 'Modo de cópia e marcadores' 'Ctrl+Shift+X: cursor próprio (h j k l, w b, v para selecionar, y copia, Esc sai). Ctrl+Alt+K marca a linha (fica tingida e com marca na régua), Ctrl+Alt+J/L pula entre marcadores.' {}

# ---------------- projeto (linha de contexto, git, servidor)
Passo projeto 'Linha de contexto' 'Na aba alvo, acima da entrada: versão do Node com aviso (o .nvmrc pede 18), a pasta termo-teste e a branch main; os scripts do package.json (dev, ola, falha) e as tarefas do tasks.json ("tarefa: precisa do editor" desligada, com o motivo).' {
    termo focus (Open-Alvo)
} -requer 'git'
Passo projeto 'Script do package.json' 'Clique no script "ola" da linha de contexto: roda com bun run e imprime "olá do script do package.json".' { termo focus (Open-Alvo) } -requer 'bun'
Passo projeto 'Tarefa do VS Code' 'Clique em "tarefa: dizer oi" (linha de contexto, ou paleta com o prefixo "tarefa"): imprime "oi da tarefa do VS Code".' { termo focus (Open-Alvo) }
Passo projeto 'Revisão de código' 'Ctrl+Shift+G (ou o +N −M da barra de status) mostra a.txt alterado e novo.txt; J/K entre arquivos, stage por arquivo, histórico com o "primeiro commit de teste".' {
    termo focus (Open-Alvo)
} -requer 'git'
Passo projeto 'Trocar e criar branch' 'Pelo botão da branch, crie "teste-branch": a linha de contexto passa a mostrar a branch nova.' { termo focus (Open-Alvo) } -requer 'git'
Passo projeto 'Servidor na aba' "Rodou bun dev: a linha de contexto vira a barra do servidor (subindo → no ar), com http://localhost:$porta (abre no painel; Ctrl+clique no navegador), o tempo no ar, Reiniciar e Parar." {
    Send-Alvo 'bun dev' -Focar
} -requer 'bun'
Passo projeto 'Portas em escuta' "Botão Portas na barra inferior (ou a paleta): a porta $porta aparece com o processo bun e a aba Teste: alvo. Teste ir para a aba e encerrar (com confirmação)." {} -requer 'bun'
Passo projeto 'Parar o servidor' 'Clique em Parar na barra do servidor: o estado muda e aparecem "Rodar de novo" e "Ver erro".' { termo focus (Open-Alvo) } -requer 'bun'

# ---------------- interface (atalhos; só olhar)
Passo interface 'Abas pelo teclado' 'Ctrl+Shift+T abre aba, Ctrl+Tab troca, Ctrl+Shift+W fecha, clique do meio fecha. Fechar a última não fecha a janela.' {}
Passo interface 'Perfis de shell' 'A seta do + lista PowerShell 7, Windows PowerShell, cmd, Git Bash, distros do WSL e hosts do ~/.ssh/config; cada modo tem ícone e cor próprios.' {}
Passo interface 'Painéis divididos' 'Ctrl+Shift+E divide ao lado, Alt+Shift+- embaixo; Alt+setas trocam o foco, Ctrl+Shift+Enter maximiza o painel e volta; arrastar o divisor e duplo clique volta a 50%.' {}
Passo interface 'Digitar em vários painéis' 'Ctrl+Alt+I: o que você digita vai também para as outras abas de shell do grupo (indicação nas abas). Ctrl+Alt+I de novo desliga.' {}
Passo interface 'Lateral' 'Ctrl+Alt+B minimiza a lateral (só ícones), Ctrl+Shift+B esconde inteira; arrastar abas muda a ordem e entra/sai de grupos; duplo clique renomeia.' {}
Passo interface 'Paleta e busca' 'Ctrl+Shift+P: busca de arquivos e comandos; abrir um arquivo mostra o visualizador rápido com cores de sintaxe.' {}
Passo interface 'Histórico (Ctrl+R)' 'Ctrl+R abre a busca aproximada no histórico; Tab alterna "só nesta pasta"; Enter põe na linha, Shift+Enter roda.' {}
Passo interface 'Sugestão e autocomplete' 'Digite "git ch" e Tab: subcomandos do git. Digite o começo de um comando já rodado: o resto aparece em cinza (→ aceita).' {}
Passo interface 'Colar e arrastar imagem' 'Copie um print (Win+Shift+S) e cole na linha: vira o caminho do PNG entre aspas, com miniatura acima da linha.' {}
Passo interface 'Configurações' 'Abra as Configurações: seções na lateral, Ctrl+F busca sem acento ("aparencia" acha "Aparência"); muda na hora; Esc limpa e fecha.' {}
Passo interface 'Atalhos configuráveis (F1)' 'F1 abre os atalhos; troque um, veja a dica na paleta mudar, e volte ao padrão com a seta circular.' {}
Passo interface 'Temas e fundo' 'Troque o tema; em Temas → Importar… aceite um .itermcolors ou JSON do Windows Terminal; em Imagem de fundo, adicione uma imagem com opacidade e desfoque.' {}
Passo interface 'Central de avisos' 'Sino na barra de título (ou Ctrl+Shift+O): avisos deste teste agrupados por dia; clicar marca como lido e leva à aba.' {}
Passo interface 'Layouts salvos' 'Salve o layout atual (abas, grupos, divisões) e reabra pela seta do + ou pela paleta.' {}
Passo interface 'Nova janela e bandeja' 'Ctrl+Shift+N abre outra janela. Com o modo bandeja ligado, fechar manda para a bandeja com as abas rodando.' {}
Passo interface 'Restaurar a saída' 'Feche e reabra o Termo: as abas voltam com o fim da saída acima de um separador, com cores.' {}
Passo interface 'Atualização' 'O botão de atualização na barra de título procura versão nova e mostra o resultado.' {}

# ---------------- claude (gasta uso)
Passo claude 'Aba do Claude Code' 'Ctrl+Shift+K (ou ✦ Claude) abre o Claude; a barra mostra modelo, esforço, modo de permissão, contexto e custo; o avatar da aba muda de estado.' {}
Passo claude 'termo claude' 'Abriu uma aba do Claude no grupo "Teste Termo" com a mensagem "diga só: oi do teste". O avatar passa por pensando → pronto.' {
    termo claude --grupo $grupo $pasta 'diga só: oi do teste e nada mais'
}
Passo claude 'Explicar e Corrigir erro' 'No bloco vermelho da aba alvo, "Explicar" mostra a causa; "Corrigir" manda comando, código e saída para uma aba do Claude na mesma pasta.' { termo focus (Open-Alvo) }
Passo claude '# vira comando' 'Na aba alvo, digite "# listar os 5 maiores arquivos desta pasta" e Enter: vira um comando do PowerShell na linha (não roda sozinho).' { termo focus (Open-Alvo) }
Passo claude 'Blocos para o Claude' 'Selecione blocos (Shift+↑/↓) e Ctrl+Enter: comando, pasta, código e saída vão para a aba do Claude sem enviar.' { termo focus (Open-Alvo) }
Passo claude 'Sessões e bateria' 'Ctrl+Shift+A abre Sessões (cartões, árvore das abas); a bateria do uso na barra de título abre o painel com sessão e semana.' {}
Passo claude 'Commit pelo Claude' 'Na revisão (Ctrl+Shift+G) da aba alvo, faça stage de a.txt e peça a mensagem ao Claude; Commitar commita só o stage.' { termo focus (Open-Alvo) } -requer 'git'

# ================================================================ execução

$selecionados = @($passos | Where-Object { $Secao -contains $_.Secao })
if ($Lista) {
    $i = 0
    foreach ($p in $selecionados) { $i++; '{0,3}. [{1}] {2}' -f $i, $p.Secao, $p.Nome }
    exit 0
}

Write-Host "`nRoteiro de teste do Termo — $($selecionados.Count) passos em: $($Secao -join ', ')" -ForegroundColor Cyan
Write-Host "Pasta de teste: $pasta"
New-Fixtures
if ($minhaAba) { termo title 'Teste do Termo' | Out-Null }

$resultados = [System.Collections.Generic.List[object]]::new()
$i = 0
$sair = $false
foreach ($p in $selecionados) {
    $i++
    if ($i -lt $Inicio) { continue }
    if ($p.Requer -eq 'git' -and -not $temGit) { $resultados.Add([pscustomobject]@{ N = $i; Secao = $p.Secao; Nome = $p.Nome; Status = 'sem git'; Nota = '' }); continue }
    if ($p.Requer -eq 'bun' -and -not $temBun) { $resultados.Add([pscustomobject]@{ N = $i; Secao = $p.Secao; Nome = $p.Nome; Status = 'sem bun'; Nota = '' }); continue }

    do {
        $repetir = $false
        Write-Host ''
        Write-Host ('─' * 70) -ForegroundColor DarkGray
        Write-Host ("[{0}/{1}] {2} · {3}" -f $i, $selecionados.Count, $p.Secao, $p.Nome) -ForegroundColor Cyan
        if ($p.Acao) {
            try { & $p.Acao } catch { Write-Host "Erro ao rodar o passo: $_" -ForegroundColor Red }
        }
        Write-Host "Confira: $($p.Veja)" -ForegroundColor Yellow
        Write-Host '[s] funcionou  [n] não  [p] pular  [r] repetir  [q] sair: ' -NoNewline
        $tecla = $null
        while ($tecla -notin 's', 'n', 'p', 'r', 'q') { $tecla = [string][char]::ToLower([Console]::ReadKey($true).KeyChar) }
        Write-Host $tecla
        $nota = ''
        switch ($tecla) {
            's' { $status = 'ok' }
            'n' { $status = 'FALHOU'; $nota = Read-Host 'O que aconteceu? (Enter para deixar em branco)' }
            'p' { $status = 'pulado' }
            'r' { $repetir = $true }
            'q' { $sair = $true }
        }
    } while ($repetir)
    if ($sair) { break }
    $resultados.Add([pscustomobject]@{ N = $i; Secao = $p.Secao; Nome = $p.Nome; Status = $status; Nota = $nota })
    if ($minhaAba) { termo title ("Teste do Termo {0}/{1}" -f $i, $selecionados.Count) | Out-Null }
}

# ---------------------------------------------------------------- relatório

$ok = @($resultados | Where-Object Status -eq 'ok').Count
$falhas = @($resultados | Where-Object Status -eq 'FALHOU')
$outros = $resultados.Count - $ok - $falhas.Count
$relatorio = Join-Path $pasta ("relatorio-{0:yyyyMMdd-HHmm}.md" -f (Get-Date))
$linhas = @(
    "# Teste do Termo — $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
    ''
    "Versão: $(termo --version 2>$null)  ·  $ok ok, $($falhas.Count) falharam, $outros pulados ou sem requisito"
    ''
    '| # | Seção | Função | Resultado | Observação |'
    '|---|---|---|---|---|'
) + ($resultados | ForEach-Object { "| $($_.N) | $($_.Secao) | $($_.Nome) | $($_.Status) | $($_.Nota -replace '\|', '/') |" })
Set-Content $relatorio ($linhas -join "`n")

Write-Host ''
Write-Host ('═' * 70) -ForegroundColor DarkGray
Write-Host "Resultado: $ok ok · $($falhas.Count) falharam · $outros pulados" -ForegroundColor $(if ($falhas.Count) { 'Red' } else { 'Green' })
foreach ($f in $falhas) { Write-Host "  ✕ $($f.N). $($f.Nome)$(if ($f.Nota) { " — $($f.Nota)" })" -ForegroundColor Red }
Write-Host "Relatório: $relatorio"

if ($minhaAba) {
    termo nota ("Teste: {0} ok, {1} falharam, {2} pulados. Relatório em {3}" -f $ok, $falhas.Count, $outros, $relatorio) | Out-Null
    termo title ("Teste do Termo: {0} ok, {1} falhas" -f $ok, $falhas.Count) | Out-Null
}

$alvo = Find-Aba $nomeAlvo
if ($alvo) {
    Write-Host "Fechar a aba de teste ""$nomeAlvo""? [s/n] " -NoNewline
    if ([string][char]::ToLower([Console]::ReadKey($true).KeyChar) -eq 's') { termo close $alvo.key | Out-Null; Write-Host 's' } else { Write-Host 'n' }
}
