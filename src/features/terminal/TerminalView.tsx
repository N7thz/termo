import { getCurrentWebview } from '@tauri-apps/api/webview'
import { FitAddon } from '@xterm/addon-fit'
import { ImageAddon } from '@xterm/addon-image'
import { LigaturesAddon } from '@xterm/addon-ligatures'
import { SearchAddon } from '@xterm/addon-search'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { type ITheme, Terminal } from '@xterm/xterm'
import { useCallback, useEffect, useRef, useState } from 'react'
import { copyText } from '../../lib/clipboard'
import { ipc } from '../../lib/ipc'
import { SkeletonBar } from '../../lib/Skeleton'
import type { GitInfo, PathSuggestion, SessionKind, Settings, TabLaunch } from '../../shared/types'
import { type AgentState, afterKey } from '../agent-status/agentState'
import { AiPanel, type AiPanelState } from '../ai/AiPanel'
import { AttachmentStrip } from '../attachments/AttachmentStrip'
import { type Attachment, addAttachments, type PathTarget, pathsText } from '../attachments/attachments'
import { PathSuggestions, type SuggestionsPosition } from '../autocomplete/PathSuggestions'
import { extractQuery } from '../autocomplete/query'
import { ShellIntegration } from '../autocomplete/shellIntegration'
import { isTranslucent } from '../background/background'
import { type BlockExportAnchor, BlockExportMenu } from '../blocks/BlockExportMenu'
import { BlockFilter } from '../blocks/BlockFilter'
import { blocksForClaude, type ExportBlock, errorForClaude } from '../blocks/blockExport'
import { blockKeyAction } from '../blocks/blockNav'
import { CommandBlocks, SAVE_WORKFLOW_EVENT, type StickyBlock } from '../blocks/commandBlocks'
import { DataViewer } from '../blocks/DataViewer'
import { detectData, type OutputData } from '../blocks/dataView'
import { ImagePreview, type ImagePreviewAnchor } from '../blocks/ImagePreview'
import { TerminalBookmarks } from '../bookmarks/bookmarks'
import { openLink } from '../browser/links'
import { ClaudeBar } from '../claude-bar/ClaudeBar'
import { imagePasteKey } from '../claude-bar/claude'
import type { TerminalActions } from '../context-menu/types'
import { FileCard, type FileCardTarget } from '../files/FileCard'
import { ErrorPanel, type ErrorPanelState } from '../highlights/ErrorPanel'
import { pathFromSelection, type Severity, type TriggerHit } from '../highlights/matchers'
import { SearchBar } from '../highlights/SearchBar'
import { TerminalHighlights } from '../highlights/terminalHighlights'
import { HistorySearch } from '../history-search/HistorySearch'
import { CommandLog, type LoggedCommand } from '../history-search/history'
import { InputEditor, type InputEditorApi } from '../input/InputEditor'
import type { NodeInfo } from '../node-version/types'
import { type FinishedCommand, watchCommands } from '../notifications/notifications'
import type { ProblemGroup } from '../problems/store'
import { problemReporter } from '../problems/terminalProblems'
import { attachScrollback } from '../scrollback/scrollback'
import { ServerBar } from '../server/ServerBar'
import type { ServerAction, ServerInfo } from '../server/server'
import { ServerWatch } from '../server/serverWatch'
import { registerSessionLinks } from '../sessions/sessionLinks'
import { terminalFontFamily } from '../settings/fonts'
import { terminalFontSize } from '../settings/interfaceSize'
import { MODE_TONE, modeOf } from '../shell-profiles/modes'
import { isAppShortcut } from '../tabs/shortcuts'
import { ContextBar } from './ContextBar'
import { CopyModeOverlay } from './CopyModeOverlay'
import { isPrimaryClick, refreshLinksOnChange, registerWrappedUrlLinks } from './lineLinks'
import { attachProgramOsc, type Progress } from './programOsc'
import { isClaudePrompt, stepPrompt } from './promptNav'
import { type CellGeometry, QuickSelectOverlay } from './QuickSelectOverlay'
import { findTargets, readScreen, type Target } from './quickSelect'
import { ScrollNav } from './ScrollNav'
import { StickyCommand, type StickyPlace } from './StickyCommand'
import { webglPool } from './webglPool'

interface Props {
  kind: SessionKind
  /** Perfil de shell da aba (`pwsh`, `cmd`, `wsl:Ubuntu`...). Sem ele, vale `defaultShell`. Só vale na abertura. */
  shell?: string
  /** O backend abriu este shell: a aba guarda para a restauração reabrir igual. */
  onShell?: (shell: string) => void
  /** Aba com o foco (recebe o teclado). */
  active: boolean
  /** Aparece na tela; na tela dividida, a outra metade aparece sem ser a ativa. Padrão: `active`. */
  visible?: boolean
  /** O terminal recebeu o foco (clique na metade da tela dividida). */
  onFocus?: () => void
  settings: Settings
  /** Cores do terminal do tema ativo; trocam ao vivo. */
  terminalTheme: ITheme
  cwd?: string
  onTitle: (title: string) => void
  /** O backend pode trocar o tipo (ex.: Claude não instalado vira shell). */
  onKind: (kind: SessionKind) => void
  onClose: () => void
  /** Linha de erro/aviso nova na saída (para o contador da aba). */
  onSeverity?: (severity: Severity) => void
  /** Entrega as ações do xterm para o menu do botão direito; `null` quando o terminal some. */
  onActions?: (actions: TerminalActions | null) => void
  /** Pasta atual da aba (a cada mudança). */
  onCwd?: (cwd: string) => void
  /** Prompt novo: um comando terminou (bom momento para atualizar o git). */
  onPrompt?: () => void
  /** Estado do Claude Code da aba, vindo dos hooks (pensando, trabalhando, esperando...). */
  onAgent?: (state: AgentState) => void
  /** Id da conversa do Claude Code que roda na aba (para achar o plano no coord); `null` sem Claude. */
  onClaudeSession?: (sessionId: string | null) => void
  /** Um comando terminou (texto, código e duração), para o aviso de comando longo. */
  onCommandEnd?: (cmd: FinishedCommand) => void
  /** Id onde guardar o fim da saída (`undefined` = não guarda). Lido só ao abrir o terminal. */
  outputId?: string
  /** Escreve o texto guardado em `outputId` antes de abrir o shell (aba restaurada). */
  restoreOutput?: boolean
  /** Git da pasta da aba, para a linha de contexto (`null` fora de repositório). */
  git?: GitInfo | null
  /** Comando rodado no primeiro prompt da aba (ex.: `claude --resume <id>`, vindo da página de Sessões). */
  initialCommand?: string
  /** Aba do Claude aberta pela linha de comando (`termo.exe --claude ... -- <args>`): repassada ao claude. */
  launch?: TabLaunch
  /** O que a pessoa digitou nesta aba (para digitar em vários painéis). */
  onInput?: (data: string) => void
  /** Manda texto (os blocos selecionados) para uma aba do Claude Code, sem Enter. */
  onSendToClaude?: (text: string) => void
  /** Manda um pedido de correção (o erro de um comando) ao Claude Code da pasta, com Enter. */
  onFixWithClaude?: (text: string) => void
  /** Progresso mandado pelo programa (OSC 9;4); `null` quando acaba ou o processo sai. */
  onProgress?: (progress: Progress | null) => void
  /** Aviso mandado pelo programa (OSC 9 / OSC 777), já com a opção conferida e limitado no tempo. */
  onProgramNotice?: (title: string, body: string) => void
  /** Uma regra própria com avisar/marcar casou com uma linha nova da saída (gatilho). */
  onTrigger?: (hit: TriggerHit) => void
  /** Servidor rodando na aba (dev server): estado para o cartão da aba; `null` sem servidor. */
  onServer?: (info: ServerInfo | null) => void
  /** Problemas (erros/avisos de compiladores e linters) de um comando que terminou; `null` ao fechar a aba. */
  onProblems?: (group: ProblemGroup | null) => void
}

const highlightColors = (t: ITheme) => ({
  error: (t.red as string) ?? '#f7768e',
  warning: (t.yellow as string) ?? '#e0af68',
})

const dim = (s: string) => `\x1b[2m${s}\x1b[0m`
// A régua da direita (marcas e busca) vem com uma borda branca de 1px por padrão; sem ela, some a linha vertical.
const withRuler = (theme: ITheme): ITheme => {
  // Barra de rolagem discreta, na cor do texto do tema (o padrão do xterm é um branco forte).
  const fg = typeof theme.foreground === 'string' && /^#[0-9a-f]{6}$/i.test(theme.foreground) ? theme.foreground : null
  return {
    ...theme,
    overviewRulerBorder: 'transparent',
    ...(fg && {
      scrollbarSliderBackground: `${fg}26`,
      scrollbarSliderHoverBackground: `${fg}40`,
      scrollbarSliderActiveBackground: `${fg}59`,
    }),
  }
}

const warn = (s: string) => `\x1b[33m⚠ ${s}\x1b[0m\r\n`
/** Espaço mínimo acima do cursor para a lista abrir para cima. */
/** Espaço entre as linhas: folga para ler saída no shell, nenhuma em programas de tela cheia (caixas contínuas). */
const LINE_HEIGHT = { shell: 1.2, fullscreen: 1 } as const

const ROOM_ABOVE = 140
/** Tempo parado num caminho até o card do arquivo aparecer. */
const FILE_CARD_DELAY = 350

export function TerminalView({
  kind,
  shell: shellProfile,
  active,
  visible = active,
  onFocus,
  settings,
  terminalTheme,
  cwd,
  onTitle,
  onKind,
  onShell,
  onClose,
  onSeverity,
  onActions,
  onCwd,
  onPrompt,
  onAgent,
  onClaudeSession,
  onCommandEnd,
  outputId,
  restoreOutput,
  git = null,
  initialCommand,
  launch,
  onInput,
  onSendToClaude,
  onFixWithClaude,
  onProgress,
  onProgramNotice,
  onTrigger,
  onServer,
  onProblems,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const visibleRef = useRef(visible)
  /** Dá (ou renova no pool) o WebGL deste terminal; definido junto com o terminal. */
  const attachWebglRef = useRef<() => void>(() => undefined)
  const fitRef = useRef<FitAddon | null>(null)
  const pickRef = useRef<(item: PathSuggestion) => void>(() => {})
  const dismissRef = useRef<() => void>(() => {})
  const [suggestions, setSuggestions] = useState<PathSuggestion[]>([])
  const [position, setPosition] = useState<SuggestionsPosition>({ left: 0, bottom: 0 })
  const suggestionsRef = useRef(suggestions)
  suggestionsRef.current = suggestions
  const cwdRef = useRef<string | null>(null)
  const highlightsRef = useRef<TerminalHighlights | null>(null)
  const [search, setSearch] = useState<SearchAddon | null>(null)
  // Editor de entrada: prompt ocioso (depois do 133;B), buffer alternativo (vim, less) e processo encerrado escondem a caixa.
  const [idle, setIdle] = useState(false)
  /** Explicação de erro pedida ao Claude pelo botão do bloco (null: painel fechado). */
  const [ai, setAi] = useState<AiPanelState | null>(null)
  /** Painel de informações de uma linha de erro/aviso (botão no fim dela). */
  const [errorPanel, setErrorPanel] = useState<ErrorPanelState | null>(null)
  const errorSeq = useRef(0)
  /** Prévia das imagens citadas por um bloco (botão da imagem na barra do bloco). */
  const [images, setImages] = useState<{ paths: string[]; anchor: ImagePreviewAnchor } | null>(null)
  // Card do arquivo sob o mouse; os refs seguram o card aberto enquanto o mouse está nele.
  const [fileCard, setFileCard] = useState<FileCardTarget | null>(null)
  const fileCardKeepRef = useRef<() => void>(() => {})
  const fileCardHideRef = useRef<() => void>(() => {})
  const closeFileCard = useCallback(() => setFileCard(null), [])
  /** Menu de exportar os blocos (botão do bloco ou E com blocos selecionados). */
  const [exporting, setExporting] = useState<{ blocks: ExportBlock[]; anchor: BlockExportAnchor } | null>(null)
  const aiSeq = useRef(0)
  /** Busca no histórico (Ctrl+R): aberta com a busca inicial, ou null. */
  const [historySearch, setHistorySearch] = useState<{ query: string } | null>(null)
  const commandLog = useRef<LoggedCommand[]>([])
  const editorApi = useRef<InputEditorApi | null>(null)
  /** Põe o comando na linha do shell (ou na caixa do editor), rodando ou não. */
  const putCommandRef = useRef<(command: string, run: boolean) => void>(() => {})
  const openHistoryRef = useRef<() => void>(() => {})
  /** O Ctrl+R pode abrir a busca agora: shell no prompt, fora do buffer alternativo (vim, less). */
  const historyReadyRef = useRef(false)
  /** Filtro da saída de um bloco (botão do bloco ou `/` com o bloco selecionado). */
  const [blockFilter, setBlockFilter] = useState<{ command: string; output: string } | null>(null)
  /**
   * Saída de um bloco vista como dados (árvore JSON ou tabela). `docked`: aberta sozinha ao fim do comando,
   * encaixada à direita e sem pegar o foco, para continuar digitando no terminal; fecha no próximo comando.
   */
  const [dataView, setDataView] = useState<{ command: string; view: OutputData; docked: boolean } | null>(null)
  const [altBuffer, setAltBuffer] = useState(false)
  const [dead, setDead] = useState(false)
  /** Shell abrindo (nada escrito ainda): mostra o esqueleto do prompt. Sessão restaurada já tem texto na tela. */
  const [starting, setStarting] = useState(!restoreOutput)
  const [showStarting, setShowStarting] = useState(false)
  /** Id do pty e estado do Claude da aba, para a barra do Claude. */
  const [ptyId, setPtyId] = useState<number | null>(null)
  const [agentState, setAgentState] = useState<AgentState | null>(null)
  const agentStateRef = useRef<AgentState | null>(null)
  /** Servidor rodando na aba: troca a linha de contexto pela barra do servidor. */
  const [server, setServer] = useState<ServerInfo | null>(null)
  const serverRef = useRef<ServerWatch | null>(null)
  const serverActionRef = useRef<(action: ServerAction) => void>(() => undefined)
  /**
   * O shell já mostrou um prompt. A aba do Claude roda `pwsh -NoExit -Command claude`: o primeiro prompt só
   * aparece quando o claude sai, e daí em diante ela é um shell comum (até a pessoa rodar `claude` de novo).
   */
  const [promptSeen, setPromptSeen] = useState(false)
  /** Shell no prompt: nenhum comando (nem o claude) está rodando. Lido no evento de estado do Claude. */
  const shellIdleRef = useRef(false)
  /** Claude rodando na aba: a aba do Claude Code ou um `claude` digitado no shell (os hooks avisam o estado). */
  const claudeRunning = (kind === 'claude' && !promptSeen) || (agentState != null && agentState !== 'off')
  /** Aba de shell, ou a do Claude depois que o claude saiu: ganha a barra do shell e a caixa de entrada. */
  const isShell = kind === 'shell' || (kind === 'claude' && promptSeen)
  const onClaudeSessionRef = useRef(onClaudeSession)
  onClaudeSessionRef.current = onClaudeSession
  // A cada mudança de estado do Claude, relê o id da conversa (muda no `/clear` e no `--resume`). Um pouco
  // depois, porque o hook do `SessionStart` que grava o id roda depois do que grava o estado.
  useEffect(() => {
    if (ptyId == null || agentState == null || agentState === 'off') {
      onClaudeSessionRef.current?.(null)
      return
    }
    let alive = true
    const timer = window.setTimeout(
      () =>
        void ipc.claudeSession(ptyId).then(
          (sid) => alive && onClaudeSessionRef.current?.(sid),
          () => {},
        ),
      300,
    )
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [ptyId, agentState])
  /** Manda bytes ao pty (definido quando a sessão abre). */
  const sendRef = useRef<(data: string) => void>(() => {})
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const historyRef = useRef<string[]>([])
  const submitRef = useRef<(text: string) => void>(() => {})
  const clearRef = useRef<() => void>(() => {})
  // Linha de contexto (Node, pasta, branch): pasta e node vêm do prompt.
  const [shellCwd, setShellCwd] = useState<string | null>(null)
  const [shellFamily, setShellFamily] = useState<'pwsh' | 'powershell' | 'cmd' | 'bash' | 'wsl'>('pwsh')
  const [node, setNode] = useState<NodeInfo | null>(null)
  const runRef = useRef<(command: string) => void>(() => {})
  const showEditor = settings.inputEditor && isShell && idle && !altBuffer && !dead
  const showEditorRef = useRef(showEditor)
  showEditorRef.current = showEditor
  historyReadyRef.current = settings.historySearch && isShell && idle && !altBuffer && !dead
  const openSearchRef = useRef<() => void>(() => {})
  /** Seleção rápida (Ctrl+Shift+Espaço): alvos da tela com rótulo e onde fica a grade de células. */
  const [quick, setQuick] = useState<{ targets: Target[]; geometry: CellGeometry } | null>(null)
  const [quickNote, setQuickNote] = useState<string | null>(null)
  const openQuickRef = useRef<() => void>(() => {})
  /** Modo de cópia (Ctrl+Shift+X): a grade de células enquanto está aberto. */
  const [copyMode, setCopyMode] = useState<CellGeometry | null>(null)
  /** Cabeçalho fixo: o comando cuja saída ocupa o topo da tela, e onde desenhá-lo. */
  const [sticky, setSticky] = useState<{ block: StickyBlock; place: StickyPlace } | null>(null)
  const updateStickyRef = useRef<() => void>(() => {})
  /** Saída rolada para cima (fora do buffer alternativo): mostra os botões de prompt e "ir ao fim". */
  const [scrolledUp, setScrolledUp] = useState(false)
  const stepPromptRef = useRef<(dir: 'prev' | 'next') => void>(() => {})
  const refreshDimRef = useRef<() => void>(() => {})
  const openCopyModeRef = useRef<() => void>(() => {})
  /** Abre o card de arquivo para o texto selecionado (o menu do botão direito). */
  const openSelectionFileRef = useRef<() => void>(() => {})
  /** Marcadores: marcar a linha (sob o mouse, a seleção ou a última da saída) e pular entre eles. */
  const bookmarkRef = useRef<(op: 'toggle' | 'prev' | 'next' | 'clear') => void>(() => {})
  const insertTextRef = useRef<(text: string) => void>(() => {})
  // Arquivos que entraram na linha (imagem colada, arquivos arrastados): faixa de miniaturas.
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [attachError, setAttachError] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  const insertPathsRef = useRef<(paths: string[]) => void>(() => {})
  const pasteImageRef = useRef<() => void>(() => {})
  const clearAttachments = () => {
    setAttachments((l) => (l.length ? [] : l))
    setAttachError(null)
  }
  const activeRef = useRef(active)
  activeRef.current = active
  const kindRef = useRef(kind)
  kindRef.current = kind
  /** Claude rodando na aba (a do Claude Code ou um `claude` digitado no shell): o teclado e os anexos seguem ele. */
  const claudeRef = useRef(claudeRunning)
  claudeRef.current = claudeRunning
  const shellFamilyRef = useRef(shellFamily)
  shellFamilyRef.current = shellFamily
  // Callbacks mudam a cada render; a ref evita recriar o terminal.
  const cbRef = useRef({
    onTitle,
    onKind,
    onShell,
    onClose,
    onSeverity,
    onActions,
    onCwd,
    onPrompt,
    onAgent,
    onCommandEnd,
    onInput,
    onSendToClaude,
    onFixWithClaude,
    onProgress,
    onProgramNotice,
    onTrigger,
    onServer,
    onProblems,
  })
  // Opções lidas pelos handlers do xterm, que vivem enquanto o terminal vive.
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  cbRef.current = {
    onProgress,
    onProgramNotice,
    onTrigger,
    onServer,
    onProblems,
    onTitle,
    onKind,
    onShell,
    onClose,
    onSeverity,
    onActions,
    onCwd,
    onPrompt,
    onAgent,
    onCommandEnd,
    onInput,
    onSendToClaude,
    onFixWithClaude,
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: o terminal é criado uma vez por aba; a fonte é tratada no efeito abaixo
  useEffect(() => {
    const host = hostRef.current
    const wrap = wrapRef.current
    if (!host || !wrap) return
    let sessionId: number | null = null
    let pendingCommand = initialCommand ?? null
    let disposed = false
    let exited = false

    const term = new Terminal({
      fontFamily: terminalFontFamily(settings.fontFamily),
      fontSize: terminalFontSize(settings.fontSize, settings.interfaceSize),
      lineHeight: LINE_HEIGHT.shell,
      // Caracteres que se sobrepõem à célula seguinte (alguns ícones e setas) encolhem para caber nela.
      rescaleOverlappingGlyphs: true,
      cursorBlink: true,
      cursorStyle: 'bar',
      allowProposedApi: true,
      scrollback: 10000,
      theme: withRuler(terminalTheme),
      // Fundo transparente quando há imagem de fundo atrás do terminal (features/background).
      allowTransparency: isTranslucent(terminalTheme.background),
      // Régua da direita: marcas de erro/aviso e resultados da busca.
      overviewRuler: { width: 8 },
      minimumContrastRatio: settings.minimumContrast,
      // Hiperlinks OSC 8 mandados pelos programas: sem isto o xterm abriria um popup do próprio webview
      // (com `window.open`), fora do painel e do `open_url` validado no Rust. Só http/https.
      linkHandler: {
        activate: (e, uri) => {
          if (isPrimaryClick(e) && /^https?:\/\//i.test(uri)) openLink(uri, e.ctrlKey || e.metaKey)
        },
        allowNonHttpProtocols: false,
      },
    })
    termRef.current = term
    // Progresso, avisos e copiar mandados pelos programas (OSC 9;4, 9, 777 e 52).
    const programOsc = attachProgramOsc(term, {
      onProgress: (p) => cbRef.current.onProgress?.(p),
      onNotice: (title, body) => cbRef.current.onProgramNotice?.(title, body),
      // Só a aba ativa, com a janela em foco, troca a área de transferência, e sempre com um aviso: um
      // `cat` ou uma aba em segundo plano não podem pôr um comando ali sem a pessoa ver (o Ctrl+V seguinte o rodaria).
      onCopy: (text) => {
        if (!activeRef.current || !document.hasFocus()) return
        void ipc.writeClipboard(text).then(
          () => {
            const lines = text.split('\n').length
            setQuickNote(lines > 1 ? `Programa copiou ${lines} linhas` : `Programa copiou ${text.length} caracteres`)
          },
          () => undefined,
        )
      },
      allow: () => ({
        clipboard: settingsRef.current.oscClipboard,
        notifications: settingsRef.current.oscNotifications,
      }),
    })

    const fit = new FitAddon()
    fitRef.current = fit
    term.loadAddon(fit)
    term.loadAddon(new Unicode11Addon())
    term.unicode.activeVersion = '11'
    // Clique abre no painel ao lado ou no navegador, conforme a configuração; Ctrl+clique faz o contrário.
    // Antes do WebLinksAddon: a URL que o programa quebrou em várias linhas ganha dos pedaços dela.
    const wrappedUrls = registerWrappedUrlLinks(term, (url, e) => openLink(url, e.ctrlKey || e.metaKey))
    term.loadAddon(new WebLinksAddon((e, uri) => isPrimaryClick(e) && openLink(uri, e.ctrlKey || e.metaKey)))
    // Imagens: Sixel (chafa, img2sixel) e protocolo inline do iTerm2 (imgcat).
    term.loadAddon(new ImageAddon({ sixelSupport: true, iipSupport: true, enableSizeReports: true }))

    const searchAddon = new SearchAddon()
    term.loadAddon(searchAddon)

    term.open(host)
    let serverWatch: ServerWatch | null = null
    const shell = new ShellIntegration(
      term,
      (dir) => {
        cwdRef.current = dir
        setShellCwd(dir)
        void ipc.recordDir(dir).catch(() => undefined)
        cbRef.current.onCwd?.(dir)
      },
      () => {
        cbRef.current.onPrompt?.()
        // A cada prompt: a versão pode ter mudado (fnm use, cd com --use-on-cd) sem o caminho mudar.
        void ipc
          .nodeInfo(shell.node || null, shell.cwd)
          .then((info) => !disposed && setNode((cur) => (JSON.stringify(cur) === JSON.stringify(info) ? cur : info)))
          .catch(() => undefined)
      },
      (idle) => {
        setIdle(idle)
        shellIdleRef.current = idle
        if (idle) {
          setPromptSeen(true)
          // O prompt voltou: o claude saiu, mesmo sem o hook do SessionEnd (fechado à força, caiu). A barra
          // do Claude sai, e os botões dela não digitam mais `/model` e Shift+Tab no shell.
          if (agentStateRef.current != null && agentStateRef.current !== 'off') {
            agentStateRef.current = 'off'
            setAgentState('off')
            cbRef.current.onAgent?.('off')
          }
          serverWatch?.promptReady()
        }
        // Primeiro prompt: roda o comando pedido na abertura da aba (uma vez só).
        if (idle && pendingCommand) {
          const command = pendingCommand
          pendingCommand = null
          window.setTimeout(() => runRef.current(command), 50)
        }
      },
    )
    // Comandos desta aba com a pasta em que rodaram: alimentam a busca no histórico (Ctrl+R).
    // Servidor na aba: comando de servidor rodando, endereço, erros e reinício.
    serverWatch = new ServerWatch(term, {
      onChange: (info) => {
        setServer(info)
        cbRef.current.onServer?.(info)
      },
      onRestart: (command) => window.setTimeout(() => runRef.current(command), 50),
      cwd: () => shell.cwd ?? cwdRef.current ?? null,
    })
    serverRef.current = serverWatch
    const log = new CommandLog(term, () => shell.cwd)
    commandLog.current = log.commands
    // Duração de cada comando, para o aviso do Windows de comando longo.
    const timer = watchCommands(term, (cmd) => cbRef.current.onCommandEnd?.(cmd))
    // Guarda o fim da saída para a próxima abertura (só abas de shell, com a opção ligada).
    const scroll = outputId ? attachScrollback(term, outputId) : null
    // Blocos por comando: barra de status na margem, duração e copiar/explicar na linha do prompt.
    // Painel de Problemas: os erros e avisos que a saída de cada comando mostrou.
    const problems = problemReporter(term, (g) => cbRef.current.onProblems?.(g))
    const blocks = new CommandBlocks(term, {
      finished: problems.finished,
      copy: (text) => void copyText(text),
      dimOld: () => settingsRef.current.dimOldBlocks,
      failColor: () => term.options.theme?.red ?? term.options.theme?.foreground ?? 'red',
      cwd: () => shell.cwd,
      filter: (b) => setBlockFilter(b),
      viewData: ({ command, output }) => {
        const view = detectData(output)
        if (view) setDataView({ command, view, docked: false })
      },
      jsonFound: ({ command, view }) => {
        if (!settingsRef.current.autoOpenJson) return
        // Aba ou painel escondido: fica só o botão do bloco.
        if (document.hidden || !wrap.isConnected || wrap.offsetParent === null) return
        setDataView({ command, view, docked: true })
      },
      // O próximo comando fecha a árvore que abriu sozinha (a aberta pelo botão fica até o Esc).
      commandStarted: () => setDataView((d) => (d?.docked ? null : d)),
      reopen: (command) => {
        term.paste(command)
        term.focus()
      },
      saveWorkflow: (command) => window.dispatchEvent(new CustomEvent(SAVE_WORKFLOW_EVENT, { detail: { command } })),
      findImages: (dir, candidates) => ipc.imageExisting(dir, candidates),
      sendToClaude: (list) => cbRef.current.onSendToClaude?.(blocksForClaude(list)),
      fixWithClaude: (block) => cbRef.current.onFixWithClaude?.(errorForClaude(block)),
      exportBlocks: (list, button) => {
        const w = wrap.getBoundingClientRect()
        const b = button?.getBoundingClientRect()
        setExporting({
          blocks: list,
          anchor: b ? { right: Math.max(8, w.right - b.right), top: b.bottom - w.top + 6 } : { right: 12, top: 12 },
        })
      },
      showImages: (paths, button) => {
        const b = button.getBoundingClientRect()
        const w = wrap.getBoundingClientRect()
        setImages({ paths, anchor: { right: Math.max(8, w.right - b.right), top: b.bottom - w.top + 6 } })
      },
      explain: (block) => {
        const { command, output, exitCode } = block
        const seq = ++aiSeq.current
        setAi({ command, block, status: 'loading', text: '' })
        const input = [`Comando: ${command}`, `Código de saída: ${exitCode}`, 'Saída:', output].join('\n')
        ipc
          .aiAsk('explain', input, shell.cwd)
          .then((text) => seq === aiSeq.current && setAi({ command, block, status: 'done', text }))
          .catch((err) => seq === aiSeq.current && setAi({ command, block, status: 'error', text: String(err) }))
      },
    })
    refreshDimRef.current = () => blocks.refreshDim()
    term.buffer.onBufferChange((b) => {
      const alt = b.type === 'alternate'
      setAltBuffer(alt)
      // Programas de tela cheia (vim, htop, lazygit) desenham caixas que só fecham sem folga entre as linhas.
      const lineHeight = alt ? LINE_HEIGHT.fullscreen : LINE_HEIGHT.shell
      if (term.options.lineHeight !== lineHeight) {
        term.options.lineHeight = lineHeight
        if (host.offsetWidth > 0) fit.fit()
      }
    })
    // Cabeçalho fixo do comando: recalculado uma vez por quadro ao rolar, escrever ou redimensionar.
    let stickyFrame = 0
    updateStickyRef.current = () => {
      if (stickyFrame) return
      stickyFrame = requestAnimationFrame(() => {
        stickyFrame = 0
        const buf = term.buffer.active
        const block =
          settingsRef.current.stickyCommand && kindRef.current === 'shell' && buf.type !== 'alternate'
            ? blocks.stickyAt(buf.viewportY)
            : null
        const g = block ? cellGeometry() : null
        const next =
          block && g ? { block, place: { left: g.left, top: g.top, width: term.cols * g.cellW, cellH: g.cellH } } : null
        setSticky((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
      })
    }
    term.onScroll(() => updateStickyRef.current())
    term.onScroll(() => {
      const buf = term.buffer.active
      setScrolledUp(buf.type !== 'alternate' && buf.viewportY < buf.baseY)
    })
    // Prompts: os blocos do shell; com o Claude Code rodando, as linhas `> texto` do que foi enviado.
    let promptAt: number | null = null
    stepPromptRef.current = (dir) => {
      const buf = term.buffer.active
      const lines = claudeRef.current ? [] : blocks.promptLines()
      if (claudeRef.current) {
        for (let y = 0; y < buf.length; y++) {
          const line = buf.getLine(y)
          if (line && !line.isWrapped && isClaudePrompt(line.translateToString(true))) lines.push(y)
        }
      }
      // Parte do último prompt visitado se ele ainda está na tela; senão, do fim (no fundo) ou do topo da tela.
      const view = buf.viewportY
      const from =
        promptAt != null && promptAt >= view && promptAt < view + term.rows
          ? promptAt
          : view >= buf.baseY
            ? buf.length
            : view
      promptAt = stepPrompt(lines, from, dir)
      if (promptAt == null) {
        if (dir === 'next') term.scrollToBottom()
      } else term.scrollToLine(Math.max(0, promptAt - Math.floor(term.rows / 3)))
      term.focus()
    }
    term.onWriteParsed(() => updateStickyRef.current())
    term.onResize(() => updateStickyRef.current())
    // Antes dos destaques: no mesmo lugar, o id de uma sessão ganha do link de hash do git.
    const sessionLinks = registerSessionLinks(term)
    const linkRefresh = refreshLinksOnChange(term)
    let fileShow: ReturnType<typeof setTimeout> | undefined
    let fileHide: ReturnType<typeof setTimeout> | undefined
    /** Muda a cada hover e saída: um card que esperava a pasta do Claude não abre depois que o mouse saiu. */
    let fileSeq = 0
    /** Com o menu do terminal aberto o card não aparece: abriria embaixo dele, em cima do link. */
    let menuOpen = false
    // Sai do caminho: o card espera um pouco, para dar tempo de o mouse chegar nele.
    const hideFileCard = () => {
      fileSeq++
      clearTimeout(fileShow)
      clearTimeout(fileHide)
      fileHide = setTimeout(() => setFileCard(null), 200)
    }
    fileCardKeepRef.current = () => clearTimeout(fileHide)
    fileCardHideRef.current = hideFileCard
    term.onScroll(() => {
      clearTimeout(fileShow)
      setFileCard(null)
    })
    /** Pasta para resolver um caminho relativo da saída. */
    const fileCwd = async () => {
      // O Claude Code não tem integração de shell: a pasta dele vem da linha de status (a mesma da barra).
      const claudeCwd =
        !shell.cwd && claudeRef.current && sessionId != null
          ? await ipc.claudeLine(sessionId).then(
              (l) => l?.cwd || null,
              () => null,
            )
          : null
      return shell.cwd ?? claudeCwd ?? cwd ?? null
    }
    /** Mostra o card do arquivo junto da coluna `clientX`, embaixo (ou em cima) da linha `row` da tela. */
    const showFileCard = (
      file: { path: string; line?: number; column?: number },
      folder: string | null,
      clientX: number,
      row: number,
    ) => {
      const area = wrap.getBoundingClientRect()
      const screen = term.element?.querySelector('.xterm-screen')?.getBoundingClientRect()
      if (!screen || screen.height <= 0) return
      const cell = screen.height / term.rows
      const lineTop = screen.top + row * cell - area.top
      setFileCard({
        ...file,
        cwd: folder,
        x: clientX - area.left,
        lineTop,
        lineBottom: lineTop + cell,
        width: area.width,
        height: area.height,
      })
    }
    // Abrir a seleção como arquivo: para o nome que a detecção automática não pegou ("meu arquivo lorem.pdf").
    openSelectionFileRef.current = async () => {
      const file = pathFromSelection(term.getSelection())
      const sel = term.getSelectionPosition()
      if (!file || !sel) return
      const screen = term.element?.querySelector('.xterm-screen')?.getBoundingClientRect()
      if (!screen) return
      fileSeq++
      clearTimeout(fileShow)
      clearTimeout(fileHide)
      const folder = await fileCwd()
      // O card fica embaixo do fim da seleção (ou na borda da tela, se ela rolou para fora).
      const row = Math.min(Math.max(sel.end.y - term.buffer.active.viewportY, 0), term.rows - 1)
      const x = screen.left + ((sel.start.x + sel.end.x) / 2) * (screen.width / term.cols)
      showFileCard(file, folder, x, row)
    }
    const highlights = new TerminalHighlights(term, {
      settings: settings.highlights,
      colors: highlightColors(terminalTheme),
      cwd: () => shell.cwd ?? cwd ?? null,
      onSeverity: (s) => cbRef.current.onSeverity?.(s),
      // Só a saída do processo desta aba: o texto restaurado da última vez não dispara gatilho.
      onTrigger: (hit) => sessionId != null && cbRef.current.onTrigger?.(hit),
      onFileHover: (m, e) => {
        clearTimeout(fileHide)
        clearTimeout(fileShow)
        if (menuOpen) return
        // Um instante parado em cima: passar o mouse pela saída não abre card nenhum.
        const seq = ++fileSeq
        fileShow = setTimeout(async () => {
          const folder = await fileCwd()
          if (seq !== fileSeq) return
          const screen = term.element?.querySelector('.xterm-screen')?.getBoundingClientRect()
          if (!screen || screen.height <= 0) return
          const row = Math.floor((e.clientY - screen.top) / (screen.height / term.rows))
          showFileCard({ path: m.path ?? m.text, line: m.line, column: m.column }, folder, e.clientX, row)
        }, FILE_CARD_DELAY)
      },
      onFileLeave: () => hideFileCard(),
      onErrorInfo: (text, severity) => {
        errorSeq.current++
        setErrorPanel({ text, severity, cwd: shell.cwd ?? cwd ?? null })
      },
    })
    highlightsRef.current = highlights
    openSearchRef.current = () => setSearch(searchAddon)

    // Ligaduras antes do WebGL (o WebGL precisa vir depois para aplicar o font-feature-settings).
    // Com a fonte embutida (webfont), o addon usa o conjunto padrão de ligaduras comuns.
    try {
      term.loadAddon(new LigaturesAddon())
    } catch (err) {
      console.warn('[termo] ligaduras indisponíveis', err)
    }
    // WebGL pelo pool da janela (ver webglPool): as abas escondidas há mais tempo voltam ao renderizador
    // DOM, e o terminal ganha o WebGL de novo ao aparecer (também depois de o contexto se perder).
    let webgl: WebglAddon | null = null
    let webglRetries = 0
    let webglRetry: ReturnType<typeof setTimeout> | undefined
    const releaseWebgl = () => {
      webglPool.remove(webglSlot)
      const w = webgl
      webgl = null
      w?.dispose()
    }
    const attachWebgl = () => {
      if (webgl || disposed) return
      try {
        const w = new WebglAddon()
        w.onContextLoss(() => {
          releaseWebgl()
          // Perdeu o contexto (driver, GPU reiniciada): tenta de novo algumas vezes se ainda estiver na tela.
          if (webglRetries++ < 3) {
            clearTimeout(webglRetry)
            webglRetry = setTimeout(() => visibleRef.current && attachWebglRef.current(), 1000)
          }
        })
        term.loadAddon(w)
        webgl = w
        webglPool.touch(webglSlot)
      } catch (err) {
        console.warn('[termo] WebGL indisponível, usando renderizador DOM', err)
      }
    }
    const webglSlot = { visible: () => visibleRef.current, release: releaseWebgl }
    attachWebglRef.current = () => (webgl ? webglPool.touch(webglSlot) : attachWebgl())
    attachWebgl()

    sendRef.current = (data) => send(data)
    const send = (data: string) => {
      // Falha só entre o fim do processo e o aviso de saída: o texto não tem para onde ir.
      if (sessionId != null) void ipc.write(sessionId, data).catch(() => undefined)
    }

    // Copiar e colar compartilhados pelo teclado (Ctrl+C/Ctrl+V) e pelo menu do botão direito.
    const copySelection = () => {
      // Sem aviso, a pessoa colaria o que já estava na área de transferência achando que é a seleção.
      void ipc.writeClipboard(term.getSelection()).catch((err) =>
        term.write(`
${warn(`não foi possível copiar: ${err}`)}`),
      )
      term.clearSelection()
    }
    // Caminhos (imagem colada ou arquivos arrastados) entram na linha do shell ou na caixa estilo Warp.
    const insertText = (text: string) => {
      const editor = editorApi.current
      if (showEditorRef.current && editor) {
        const cur = editor.get()
        editor.set(`${cur.replace(/\s+$/, '')}${cur.trim() ? ' ' : ''}${text.trim()} `)
        inputRef.current?.focus()
      } else {
        term.paste(text)
        term.focus()
      }
    }
    insertTextRef.current = (text) => {
      if (!exited) insertText(text)
    }
    /** Onde fica a grade de células do xterm dentro do painel (para as camadas por cima dela). */
    const cellGeometry = (): CellGeometry | null => {
      const screen = term.element?.querySelector<HTMLElement>('.xterm-screen')
      if (!screen || term.rows === 0 || term.cols === 0) return null
      const s = screen.getBoundingClientRect()
      const w = wrap.getBoundingClientRect()
      return { left: s.left - w.left, top: s.top - w.top, cellW: s.width / term.cols, cellH: s.height / term.rows }
    }
    openQuickRef.current = () => {
      const geometry = cellGeometry()
      if (!geometry) return
      const targets = findTargets(readScreen(term))
      if (targets.length === 0) {
        setQuickNote('Nada para selecionar na tela')
        return
      }
      setQuickNote(null)
      setCopyMode(null)
      setQuick({ targets, geometry })
    }
    openCopyModeRef.current = () => {
      const geometry = cellGeometry()
      if (!geometry) return
      setQuick(null)
      setQuickNote(null)
      setCopyMode(geometry)
    }
    // Marcadores na saída. A régua pinta num canvas: precisa da cor de verdade, não da variável CSS.
    const bookmarks = new TerminalBookmarks(term, () => {
      const accent = getComputedStyle(wrap).getPropertyValue('--accent').trim()
      return accent || (term.options.theme?.blue as string) || '#888888'
    })
    /** Linha do buffer sob o mouse (o último lugar em que ele passou ou clicou com o botão direito). */
    let mouseRow: number | null = null
    const rowAt = (clientY: number) => {
      const g = cellGeometry()
      if (!g) return null
      const r = Math.floor((clientY - wrap.getBoundingClientRect().top - g.top) / g.cellH)
      return r >= 0 && r < term.rows ? term.buffer.active.viewportY + r : null
    }
    const onMouse = (e: MouseEvent) => {
      mouseRow = rowAt(e.clientY)
    }
    const onMouseLeave = () => {
      mouseRow = null
    }
    wrap.addEventListener('mousemove', onMouse)
    wrap.addEventListener('contextmenu', onMouse, true)
    wrap.addEventListener('mouseleave', onMouseLeave)
    bookmarkRef.current = (op) => {
      if (op === 'prev' || op === 'next') return void bookmarks.go(op)
      if (op === 'clear') return bookmarks.clear()
      const buf = term.buffer.active
      // A seleção, senão a linha sob o mouse, senão a última linha da saída (acima do prompt).
      const line = term.getSelectionPosition()?.start.y ?? mouseRow ?? Math.max(0, buf.baseY + buf.cursorY - 1)
      bookmarks.toggle(line)
    }
    // A tela mudou de lugar: os rótulos ficariam sobre o texto errado.
    term.onScroll(() => setQuick(null))
    term.onResize(() => {
      setQuick(null)
      setCopyMode(null)
    })
    insertPathsRef.current = (paths) => {
      if (exited || paths.length === 0) return
      const target: PathTarget = claudeRef.current ? 'claude' : shellFamilyRef.current
      insertText(pathsText(paths, target))
      setAttachError(null)
      setAttachments((list) => addAttachments(list, paths))
    }
    /** Imagem copiada (print): vira um PNG temporário. No Claude a tecla de colar imagem anexa; aqui só a miniatura. */
    pasteImageRef.current = () => {
      if (claudeRef.current) send(imagePasteKey(navigator.userAgent))
      ipc
        .clipboardSaveImage()
        .then((path) => {
          if (!path) return
          if (claudeRef.current) setAttachments((list) => addAttachments(list, [path]))
          else insertPathsRef.current([path])
        })
        .catch((err) => setAttachError(`Não deu para salvar a imagem colada: ${String(err)}`))
    }
    const pasteClipboard = () => {
      ipc
        .readClipboard()
        .then(({ text, hasImage }) => {
          if (text) term.paste(text)
          else if (hasImage) pasteImageRef.current()
        })
        .catch((err) => console.warn('[termo] falha ao ler a área de transferência', err))
    }
    // Ctrl+V de imagem na caixa estilo Warp (um textarea): o navegador não cola nada; vira o caminho.
    const onEditorPaste = (e: ClipboardEvent) => {
      if (e.target !== inputRef.current || !e.clipboardData || e.clipboardData.getData('text/plain')) return
      if ([...e.clipboardData.items].some((i) => i.kind === 'file' && i.type.startsWith('image/'))) {
        e.preventDefault()
        pasteImageRef.current()
      }
    }
    wrap.addEventListener('paste', onEditorPaste, true)
    // Arrastar arquivos para a janela: entram na aba com foco (na tela dividida, a metade ativa).
    let unlistenDrop: (() => void) | undefined
    let dropDisposed = false
    void getCurrentWebview()
      .onDragDropEvent(({ payload }) => {
        if (!activeRef.current || exited) return
        if (payload.type === 'enter' || payload.type === 'over') setDropping(true)
        else if (payload.type === 'leave') setDropping(false)
        else if (payload.type === 'drop') {
          setDropping(false)
          insertPathsRef.current(payload.paths)
        }
      })
      .then((fn) => {
        if (dropDisposed) fn()
        else unlistenDrop = fn
      })
      .catch(() => undefined)

    cbRef.current.onActions?.({
      hasSelection: () => term.hasSelection(),
      copy: () => {
        copySelection()
        term.focus()
      },
      paste: () => {
        pasteClipboard()
        term.focus()
      },
      selectAll: () => term.selectAll(),
      clear: () => {
        term.clear()
        term.focus()
      },
      find: () => openSearchRef.current(),
      quickSelect: () => openQuickRef.current(),
      copyMode: () => openCopyModeRef.current(),
      openSelectionAsFile: () => openSelectionFileRef.current(),
      menuOpenChange: (open) => {
        menuOpen = open
        if (!open) return
        fileSeq++
        clearTimeout(fileShow)
        setFileCard(null)
      },
      bookmark: (op) => bookmarkRef.current(op),
      bookmarkCount: () => bookmarks.count,
      command: (text, run) => putCommandRef.current(text, run),
      pasteText: (text) => {
        term.focus()
        term.paste(text)
      },
      sendText: (text) => {
        term.focus()
        term.paste(text)
        // O Enter separado da colagem: dentro dela o Claude Code trataria como quebra de linha.
        window.setTimeout(() => send('\r'), 120)
      },
      hasFailure: () => blocks.lastFailed() != null,
      fixLastError: () => {
        const failed = blocks.lastFailed()
        if (failed) cbRef.current.onFixWithClaude?.(errorForClaude(failed))
      },
      ptyId: () => sessionId,
      server: (action) => serverActionRef.current(action),
      write: (data) => {
        if (exited) return
        if (data.includes('\r')) {
          shell.commandSubmitted()
          hide()
          clearAttachments()
        }
        send(data)
      },
    })

    // ---- Sugestões de pasta: lê a linha digitada depois do prompt e lista `cd` clicáveis ----
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    let requestSeq = 0
    /** Linha em que a pessoa apertou Esc: não mostra de novo até ela digitar outra coisa. */
    let dismissedInput: string | null = null

    const hide = () => {
      requestSeq++
      setSuggestions([])
    }

    /** Posição da lista: alinhada ao começo da linha digitada, abrindo para cima do cursor. */
    const computePosition = (): SuggestionsPosition => {
      const screen = term.element?.querySelector('.xterm-screen')
      if (!screen) return { left: 0, bottom: 0 }
      const s = screen.getBoundingClientRect()
      const w = wrap.getBoundingClientRect()
      const cellW = s.width / term.cols
      const cellH = s.height / term.rows
      const cursorTop = s.top - w.top + term.buffer.active.cursorY * cellH
      const left = Math.max(4, Math.min(s.left - w.left + shell.inputColumn * cellW, w.width - 280))
      return cursorTop >= ROOM_ABOVE ? { left, bottom: w.height - cursorTop + 4 } : { left, top: cursorTop + cellH + 4 }
    }

    const refresh = () => {
      clearTimeout(refreshTimer)
      refreshTimer = setTimeout(async () => {
        const input = shell.readInput()
        const query = extractQuery(input)
        const dir = shell.cwd
        if (query == null || !dir || input === dismissedInput) return hide()
        dismissedInput = null
        const seq = ++requestSeq
        const items = await ipc.suggestPaths(dir, query, shellFamilyRef.current).catch(() => [])
        if (disposed || seq !== requestSeq) return
        setPosition(computePosition())
        setSuggestions(items)
      }, 60)
    }

    /** Apaga o que foi digitado e executa o `cd` escolhido. */
    pickRef.current = (item) => {
      const typed = shell.readInput() ?? ''
      // End (vai para o fim da linha) + um Backspace por caractere digitado.
      send(`\x1b[F${'\x7f'.repeat(typed.length)}${item.command}\r`)
      shell.commandSubmitted()
      hide()
      term.focus()
    }

    /** Esc: fecha a lista e não reabre até a linha digitada mudar. */
    dismissRef.current = () => {
      dismissedInput = shell.readInput()
      hide()
      term.focus()
    }

    // Editor de entrada: manda a caixa para o pty pelo mesmo caminho do teclado do xterm.
    // Várias linhas vão uma por vez, cada uma com Enter: o PSReadLine continua sozinho blocos e strings abertas.
    submitRef.current = (text) => {
      send(`${text.split(/\r?\n/).join('\r')}\r`)
      shell.commandSubmitted()
      hide()
      term.focus()
    }
    clearRef.current = () => send('\x0c')
    // Comando vindo da linha de contexto (trocar o Node): apaga o que estiver digitado no prompt e executa.
    runRef.current = (command) => {
      const typed = shell.readInput() ?? ''
      send(`\x1b[F${'\x7f'.repeat(typed.length)}${command}\r`)
      shell.commandSubmitted()
      hide()
      if (showEditorRef.current) inputRef.current?.focus()
      else term.focus()
    }
    // Histórico e workflows: põe o comando na linha sem rodar (apagando o que estava digitado) ou roda.
    putCommandRef.current = (command, run) => {
      if (showEditorRef.current && editorApi.current) {
        if (run) submitRef.current(command)
        else {
          editorApi.current.set(command)
          inputRef.current?.focus()
        }
        return
      }
      const typed = shell.readInput() ?? ''
      // End (vai para o fim da linha) + um Backspace por caractere digitado.
      const clear = `\x1b[F${'\x7f'.repeat(typed.length)}`
      if (!command.includes('\n')) {
        send(`${clear}${command}${run ? '\r' : ''}`)
        if (run) {
          shell.commandSubmitted()
          hide()
        }
      } else {
        // Várias linhas: como colagem, para o shell não rodar cada linha ao receber o Enter.
        send(clear)
        term.paste(command)
        if (run) {
          window.setTimeout(() => {
            send('\r')
            shell.commandSubmitted()
            hide()
          }, 120)
        }
      }
      term.focus()
    }
    openHistoryRef.current = () => {
      if (!historyReadyRef.current) return
      hide()
      setHistorySearch({ query: showEditorRef.current ? (editorApi.current?.get() ?? '') : (shell.readInput() ?? '') })
    }

    // Copiar/colar pela área de transferência do sistema (via Rust); atalhos do app não vão ao shell.
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown') return true
      if (isAppShortcut(e)) return false
      // Ctrl+R: busca no histórico do Termo (com a opção desligada, ou fora do prompt, vai para o shell).
      if (
        e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey &&
        !e.metaKey &&
        e.key.toLowerCase() === 'r' &&
        historyReadyRef.current
      ) {
        e.preventDefault()
        openHistoryRef.current()
        return false
      }
      // Blocos: Ctrl+↑/↓ seleciona, e com um bloco selecionado Ctrl+C, Ctrl+Shift+C, Enter, / e Esc agem nele.
      // kindRef: a aba aberta como Claude vira shell quando o Claude não está instalado.
      // Com o Claude rodando num shell, as teclas são dele.
      if (kindRef.current === 'shell' && !claudeRef.current && !term.buffer.active.type.startsWith('alt')) {
        const action = blockKeyAction(e, blocks.hasSelection(), term.hasSelection())
        if (action) {
          e.preventDefault()
          blocks.perform(action)
          return false
        }
        // Qualquer outra tecla de texto sai do modo de seleção e segue para o shell.
        if (blocks.hasSelection() && e.key.length === 1 && !e.ctrlKey && !e.altKey) blocks.clearSelection()
      }
      // Ctrl+Shift+F: busca na saída.
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        openSearchRef.current()
        return false
      }
      const items = suggestionsRef.current
      if (items.length > 0) {
        // Alt+1..9 executa a sugestão; Esc só fecha a lista.
        if (e.altKey && !e.ctrlKey && /^[1-9]$/.test(e.key)) {
          const item = items[Number(e.key) - 1]
          if (item) {
            e.preventDefault()
            pickRef.current(item)
            return false
          }
        }
        // Alt+↑/↓ leva o foco para a lista (setas navegam, Enter executa, Esc volta).
        if (e.altKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault()
          wrap.querySelector<HTMLElement>('[data-slot="listbox-item"]')?.focus()
          return false
        }
        if (e.key === 'Escape') {
          dismissRef.current()
          return false
        }
      }
      // Shift+Enter no Claude quebra a linha (Esc+Enter, o mesmo que o `/terminal-setup` configura); sem isso o
      // xterm manda só o Enter e a mensagem vai embora.
      if (claudeRef.current && e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault()
        if (!exited) send('\x1b\r')
        return false
      }
      const ctrl = e.ctrlKey && !e.altKey
      const key = e.key.toLowerCase()
      if (ctrl && key === 'c' && (e.shiftKey || term.hasSelection())) {
        copySelection()
        return false
      }
      if (ctrl && key === 'v') {
        e.preventDefault()
        pasteClipboard()
        return false
      }
      return true
    })

    term.onData((data) => {
      if (exited) return cbRef.current.onClose()
      if (data.includes('\r')) {
        shell.commandSubmitted()
        hide()
        clearAttachments()
      }
      if (data.includes('')) serverWatch?.noteInterrupt()
      send(data)
      // Respondeu o pedido de permissão ou interrompeu o turno: os hooks não avisam esses dois casos.
      const keyed = afterKey(agentStateRef.current, data)
      if (keyed) {
        agentStateRef.current = keyed
        setAgentState(keyed)
        cbRef.current.onAgent?.(keyed)
      }
      cbRef.current.onInput?.(data)
    })
    term.onWriteParsed(refresh)
    term.onResize(({ cols, rows }) => {
      if (sessionId != null && !exited) void ipc.resize(sessionId, cols, rows).catch(() => undefined)
    })
    term.onTitleChange((t) => cbRef.current.onTitle(t))

    const ro = new ResizeObserver(() => {
      if (host.offsetWidth > 0) fit.fit()
    })
    ro.observe(host)

    const start = async () => {
      // Espera a fonte para medir as células certo antes de abrir o processo.
      await document.fonts.load(`${settings.fontSize}px 'JetBrains Mono'`).catch(() => undefined)
      if (disposed) return
      fit.fit()
      // Texto da última vez (sessão restaurada), antes do shell novo.
      if (restoreOutput) {
        await scroll?.restore()
        // Depois do texto restaurado (e do separador, escrito em seguida): ele não conta erros nem dispara gatilhos.
        term.write('', () => highlights.skipExisting())
      }
      if (disposed) return
      // Tamanho pedido ao abrir: se o terminal mudar enquanto o shell abre (o resize só vai ao backend
      // depois que a sessão existe), o tamanho certo é mandado em seguida.
      const opened = { cols: term.cols, rows: term.rows }
      // Bytes desenhados antes de a sessão ter id: confirmados de uma vez quando ela tiver.
      let earlyAck = 0
      let firstOutput = true
      try {
        const res = await ipc.createSession({ kind, ...opened, cwd, shell: shellProfile, launch }, (ev) => {
          if (ev.kind !== 'agent' && firstOutput) {
            firstOutput = false
            setStarting(false)
          }
          if (ev.kind === 'data') {
            // Confirma só depois de desenhar: é o que segura o backend quando a saída é enorme.
            const bytes = ev.data.length
            term.write(ev.data, () => {
              if (sessionId != null) void ipc.ack(sessionId, bytes).catch(() => undefined)
              else earlyAck += bytes
            })
          } else if (ev.kind === 'agent') {
            // Estado atrasado de um claude que já saiu (o shell está no prompt): não traz a barra de volta.
            if (shellIdleRef.current && ev.state !== 'off') return
            agentStateRef.current = ev.state
            cbRef.current.onAgent?.(ev.state)
            setAgentState(ev.state)
          } else {
            exited = true
            setDead(true)
            hide()
            cbRef.current.onProgress?.(null)
            // Sessão aberta pelo coord: a aba some junto com o claude (ou com o fechar-sessao.ps1).
            if (launch?.closeOnExit) return cbRef.current.onClose()
            const code = ev.code == null ? '' : ` (código ${ev.code})`
            term.write(`\r\n${dim(`[processo encerrado${code}: pressione qualquer tecla para fechar a aba]`)}\r\n`)
          }
        })
        if (disposed) return void ipc.kill(res.id).catch(() => undefined)
        sessionId = res.id
        setPtyId(res.id)
        if (earlyAck > 0) void ipc.ack(res.id, earlyAck).catch(() => undefined)
        if (term.cols !== opened.cols || term.rows !== opened.rows) {
          void ipc.resize(res.id, term.cols, term.rows).catch(() => undefined)
        }
        for (const w of res.warnings) term.write(warn(w))
        if (res.kind !== kind) cbRef.current.onKind(res.kind)
        setShellFamily(
          res.shell.startsWith('wsl')
            ? 'wsl'
            : res.shell.startsWith('ssh:')
              ? 'bash'
              : (res.shell as 'pwsh' | 'powershell' | 'cmd' | 'bash'),
        )
        cbRef.current.onShell?.(res.shell)
        term.focus()
      } catch (err) {
        exited = true
        setStarting(false)
        term.write(`\x1b[31m✖ Não foi possível abrir o terminal: ${String(err)}\x1b[0m\r\n`)
        term.write(dim('[pressione qualquer tecla para fechar a aba]'))
      }
    }
    void start()

    return () => {
      disposed = true
      clearTimeout(refreshTimer)
      cancelAnimationFrame(stickyFrame)
      ro.disconnect()
      wrap.removeEventListener('paste', onEditorPaste, true)
      if (sessionId != null) void ipc.kill(sessionId).catch(() => undefined)
      highlights.dispose()
      sessionLinks.dispose()
      linkRefresh.dispose()
      wrappedUrls.dispose()
      highlightsRef.current = null
      cbRef.current.onActions?.(null)
      blocks.dispose()
      clearTimeout(fileShow)
      clearTimeout(fileHide)
      problems.dispose()
      bookmarks.dispose()
      wrap.removeEventListener('mousemove', onMouse)
      wrap.removeEventListener('contextmenu', onMouse, true)
      wrap.removeEventListener('mouseleave', onMouseLeave)
      log.dispose()
      serverWatch?.dispose()
      serverRef.current = null
      cbRef.current.onServer?.(null)
      timer.dispose()
      scroll?.dispose()
      shell.dispose()
      dropDisposed = true
      unlistenDrop?.()
      programOsc.dispose()
      cbRef.current.onProgress?.(null)
      clearTimeout(webglRetry)
      webglPool.remove(webglSlot)
      term.dispose()
    }
  }, [])

  // Ao aparecer, o terminal volta (ou vai para a frente) no pool de WebGL.
  useEffect(() => {
    visibleRef.current = visible
    if (visible) attachWebglRef.current()
  }, [visible])

  // "Terminou" à vista vira "pronto" na cena da barra, como na lateral (o App faz o mesmo no mapa das abas).
  useEffect(() => {
    if (visible && agentState === 'done') {
      agentStateRef.current = 'idle'
      setAgentState('idle')
    }
  }, [visible, agentState])

  // Configurações e cores dos destaques valem para a saída daqui em diante.
  useEffect(() => {
    highlightsRef.current?.update({ settings: settings.highlights, colors: highlightColors(terminalTheme) })
  }, [settings.highlights, terminalTheme])

  useEffect(() => {
    const term = termRef.current
    if (!term) return
    term.options.fontFamily = terminalFontFamily(settings.fontFamily)
    term.options.fontSize = terminalFontSize(settings.fontSize, settings.interfaceSize)
    fitRef.current?.fit()
  }, [settings.fontFamily, settings.fontSize, settings.interfaceSize])

  useEffect(() => {
    const term = termRef.current
    if (!term) return
    term.options.allowTransparency = isTranslucent(terminalTheme.background)
    term.options.theme = withRuler(terminalTheme)
  }, [terminalTheme])

  useEffect(() => {
    if (termRef.current) termRef.current.options.minimumContrastRatio = settings.minimumContrast
  }, [settings.minimumContrast])

  // Ligar ou desligar o cabeçalho fixo vale na hora.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refaz só quando a opção muda
  useEffect(() => updateStickyRef.current(), [settings.stickyCommand])

  // Ligar ou desligar o esmaecimento dos comandos anteriores vale na hora.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refaz só quando a opção muda
  useEffect(() => refreshDimRef.current(), [settings.dimOldBlocks])

  // Ctrl+Shift+Espaço abre a seleção rápida e Ctrl+Shift+X o modo de cópia, do xterm ou do editor de
  // entrada (captura antes deles).
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const onKey = (e: KeyboardEvent) => {
      // Marcadores: Ctrl+Alt+K marca/desmarca, Ctrl+Alt+J/L vai ao anterior/próximo (como a extensão Bookmarks).
      // O AltGr chega como Ctrl+Alt: com o estado AltGraph ligado, a tecla é texto e segue.
      if (e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && !e.getModifierState('AltGraph')) {
        const op = e.code === 'KeyK' ? 'toggle' : e.code === 'KeyJ' ? 'prev' : e.code === 'KeyL' ? 'next' : null
        if (op) {
          e.preventDefault()
          e.stopPropagation()
          bookmarkRef.current(op)
          return
        }
      }
      if (!e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey) return
      const open = e.code === 'Space' ? openQuickRef : e.code === 'KeyX' ? openCopyModeRef : null
      if (!open) return
      e.preventDefault()
      e.stopPropagation()
      open.current()
    }
    wrap.addEventListener('keydown', onKey, true)
    return () => wrap.removeEventListener('keydown', onKey, true)
  }, [])

  // "Copiado" e "nada para selecionar" somem sozinhos.
  useEffect(() => {
    if (!quickNote) return
    const t = window.setTimeout(() => setQuickNote(null), 1600)
    return () => window.clearTimeout(t)
  }, [quickNote])

  const closeQuick = () => {
    setQuick(null)
    requestAnimationFrame(() => {
      if (showEditorRef.current) inputRef.current?.focus()
      else termRef.current?.focus()
    })
  }

  // Foco vindo de dentro do xterm (clique na metade da tela dividida): avisa quem controla a aba ativa.
  const onFocusRef = useRef(onFocus)
  onFocusRef.current = onFocus
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const handler = () => onFocusRef.current?.()
    wrap.addEventListener('focusin', handler)
    return () => wrap.removeEventListener('focusin', handler)
  }, [])

  useEffect(() => {
    if (!active) return
    requestAnimationFrame(() => {
      fitRef.current?.fit()
      if (showEditorRef.current) inputRef.current?.focus()
      else termRef.current?.focus()
    })
  }, [active])

  // A caixa aparece (prompt ocioso): ela recebe o teclado. Quando some, o foco já foi para o xterm no Enter.
  useEffect(() => {
    if (showEditor && active) inputRef.current?.focus()
  }, [showEditor, active])

  // Só depois de 300 ms: abertura rápida não pisca nada; WSL e SSH, que demoram, mostram o esqueleto.
  useEffect(() => {
    if (!starting) return setShowStarting(false)
    const t = window.setTimeout(() => setShowStarting(true), 300)
    return () => window.clearTimeout(t)
  }, [starting])

  /** Ações do servidor: da barra no terminal e, pelo `onActions`, do cartão da lateral e do painel de servidores. */
  const serverAction = (action: ServerAction) => {
    const watch = serverRef.current
    if (!watch) return
    if (action === 'error' || action === 'warning') {
      watch.jumpTo(action)
      return
    }
    if (action === 'restart') {
      // Só manda Ctrl+C se o servidor ainda roda; já saído (inclusive "porta ocupada"), o shell está no prompt.
      const running = watch.isRunning
      watch.restart()
      if (running) sendRef.current('')
    } else if (action === 'stop') {
      watch.noteInterrupt()
      sendRef.current('')
    } else if (ptyId != null) {
      // Encerra o que o shell abriu (o servidor e os filhos dele); o shell e a aba continuam.
      void ipc.killChildren(ptyId).catch(() => sendRef.current(''))
    } else sendRef.current('')
    termRef.current?.focus()
  }
  serverActionRef.current = serverAction

  return (
    <div
      // `pointer-events-auto`: a área do menu de contexto (TerminalMenu) em volta não pega cliques; só a aba visível pega.
      className={`group/term pointer-events-auto absolute inset-0 flex flex-col pt-3 pr-2 pb-3 pl-5 ${visible ? 'visible' : 'invisible'}`}
      data-terminal-active={active || undefined}
      ref={wrapRef}
    >
      {/* Faixa fina no tom do modo (PowerShell, cmd, WSL, Claude): distingue as abas de relance. */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-1 right-2 left-5 h-0.5 rounded-full opacity-60 [transition:background-color_200ms_ease-out]"
        style={{ background: MODE_TONE[modeOf(kind, shellProfile)] }}
      />
      <div className="min-h-0 w-full flex-1" ref={hostRef} />
      {starting && showStarting && (
        <ShellStarting fontSize={terminalFontSize(settings.fontSize, settings.interfaceSize)} />
      )}
      {!altBuffer && !quick && !copyMode && (
        <ScrollNav
          scrolledUp={scrolledUp}
          onPrompt={(dir) => stepPromptRef.current(dir)}
          onBottom={() => {
            termRef.current?.scrollToBottom()
            termRef.current?.focus()
          }}
        />
      )}
      {sticky && !quick && !copyMode && (
        <StickyCommand
          block={sticky.block}
          place={sticky.place}
          fontFamily={settings.fontFamily}
          fontSize={terminalFontSize(settings.fontSize, settings.interfaceSize)}
          onJump={() => {
            const term = termRef.current
            if (!term) return
            term.scrollToLine(Math.max(0, sticky.block.promptLine))
            term.focus()
          }}
        />
      )}
      {copyMode && termRef.current && (
        <CopyModeOverlay
          term={termRef.current}
          geometry={copyMode}
          onDone={(text) => {
            setCopyMode(null)
            if (text) {
              void ipc.writeClipboard(text).then(
                () => {
                  const lines = text.split('\n').length
                  setQuickNote(
                    lines > 1
                      ? `Copiadas ${lines} linhas`
                      : `Copiado: ${text.length > 60 ? `${text.slice(0, 59)}…` : text}`,
                  )
                },
                () => setQuickNote('Não deu para copiar'),
              )
            }
            requestAnimationFrame(() => {
              if (showEditorRef.current) inputRef.current?.focus()
              else termRef.current?.focus()
            })
          }}
        />
      )}
      {quick && (
        <QuickSelectOverlay
          targets={quick.targets}
          geometry={quick.geometry}
          onClose={closeQuick}
          onPick={(target, insert) => {
            closeQuick()
            if (insert) {
              insertTextRef.current(target.text)
              return
            }
            void ipc.writeClipboard(target.text).then(
              () => setQuickNote(`Copiado: ${target.text.length > 60 ? `${target.text.slice(0, 59)}…` : target.text}`),
              () => setQuickNote('Não deu para copiar'),
            )
          }}
        />
      )}
      {quickNote && (
        <div
          role="status"
          className="pointer-events-none absolute top-3 left-1/2 z-20 max-w-[80%] -translate-x-1/2 animate-pop-in truncate rounded-md border border-hairline bg-surface px-2.5 py-1 font-mono text-[12px] text-text shadow-tip motion-reduce:animate-none"
        >
          {quickNote}
        </div>
      )}
      {/* Tela dividida: o painel sem o foco fica apagado; o clique passa e o foca. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 bg-bg [transition:opacity_180ms_ease-out] motion-reduce:transition-none ${
          settings.dimInactivePane && visible && !active ? 'opacity-40' : 'opacity-0'
        }`}
      />
      <PathSuggestions
        items={suggestions}
        position={position}
        onPick={(item) => pickRef.current(item)}
        onDismiss={() => dismissRef.current()}
      />
      {!dead && (
        <AttachmentStrip
          items={attachments}
          error={attachError}
          onDismiss={(path) => setAttachments((l) => l.filter((a) => a.path !== path))}
          onDismissError={() => setAttachError(null)}
        />
      )}
      {dropping && active && !dead && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-2 grid place-items-center rounded-[12px] border-2 border-dashed border-accent bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] text-[13px] text-text"
        >
          <span className="rounded-md bg-surface px-2.5 py-1 shadow-tip">Solte para inserir o caminho</span>
        </div>
      )}
      {claudeRunning && !dead && (
        <ClaudeBar
          ptyId={ptyId}
          agentState={agentState === 'off' ? null : agentState}
          cwd={cwd ?? null}
          git={git}
          theme={terminalTheme}
          fontFamily={settings.fontFamily}
          fontSize={terminalFontSize(settings.fontSize, settings.interfaceSize)}
          visible={visible}
          onKeys={(data) => {
            sendRef.current(data)
            termRef.current?.focus()
          }}
          onCommand={(command) => {
            // O texto e o Enter separados: o Enter junto do texto o Claude Code trataria como colagem.
            sendRef.current(command)
            window.setTimeout(() => sendRef.current('\r'), 80)
            termRef.current?.focus()
          }}
        />
      )}
      {!claudeRunning && isShell && !altBuffer && !dead && server && (
        <ServerBar
          info={server}
          fontFamily={settings.fontFamily}
          fontSize={terminalFontSize(settings.fontSize, settings.interfaceSize)}
          onOpen={(url, invert) => openLink(url, invert)}
          onRestart={() => serverAction('restart')}
          onStop={() => serverAction('stop')}
          onForceStop={() => serverAction('force-stop')}
          onJump={(kind) => serverAction(kind)}
        />
      )}
      {!claudeRunning && isShell && !altBuffer && !dead && !server && (
        <ContextBar
          cwd={shellCwd}
          git={git}
          node={node}
          theme={terminalTheme}
          fontFamily={settings.fontFamily}
          fontSize={terminalFontSize(settings.fontSize, settings.interfaceSize)}
          idle={idle}
          family={shellFamily}
          onRun={(command) => runRef.current(command)}
        />
      )}
      {settings.inputEditor && isShell && (
        <InputEditor
          open={showEditor}
          theme={terminalTheme}
          fontFamily={settings.fontFamily}
          fontSize={terminalFontSize(settings.fontSize, settings.interfaceSize)}
          inputRef={inputRef}
          history={historyRef}
          cwd={() => cwdRef.current}
          onSubmit={(text) => {
            clearAttachments()
            submitRef.current(text)
            onInput?.(`${text.split(/\r?\n/).join('\r')}\r`)
          }}
          onEscape={() => termRef.current?.focus()}
          onClear={() => clearRef.current()}
          onSearchHistory={settings.historySearch ? () => openHistoryRef.current() : undefined}
          api={editorApi}
        />
      )}
      {historySearch && (
        <HistorySearch
          fontFamily={settings.fontFamily}
          fontSize={terminalFontSize(settings.fontSize, settings.interfaceSize)}
          initialQuery={historySearch.query}
          cwd={shellCwd}
          session={() => commandLog.current}
          onPick={(command, run) => {
            setHistorySearch(null)
            putCommandRef.current(command, run)
          }}
          onClose={() => {
            setHistorySearch(null)
            if (showEditorRef.current) inputRef.current?.focus()
            else termRef.current?.focus()
          }}
        />
      )}
      {errorPanel && (
        <ErrorPanel
          state={errorPanel}
          fontFamily={settings.fontFamily}
          onClose={() => {
            errorSeq.current++
            setErrorPanel(null)
            termRef.current?.focus()
          }}
          onCopy={(text) => void copyText(text)}
          onExplain={() => {
            const seq = ++errorSeq.current
            const done = (status: 'done' | 'error', text: string) =>
              seq === errorSeq.current && setErrorPanel((cur) => cur && { ...cur, explain: { status, text } })
            setErrorPanel((cur) => cur && { ...cur, explain: { status: 'loading', text: '' } })
            ipc
              .aiAsk('explain', `Erro na saída de um programa rodando no terminal:\n${errorPanel.text}`, errorPanel.cwd)
              .then((text) => done('done', text))
              .catch((err) => done('error', String(err)))
          }}
        />
      )}
      {ai && (
        <AiPanel
          state={ai}
          fontFamily={settings.fontFamily}
          onClose={() => {
            aiSeq.current++
            setAi(null)
            termRef.current?.focus()
          }}
          onCopy={(text) => void copyText(text)}
          onRun={(command) => {
            setAi(null)
            runRef.current(command)
          }}
          onFix={
            ai.block && onFixWithClaude
              ? () => {
                  const block = ai.block
                  aiSeq.current++
                  setAi(null)
                  if (block) onFixWithClaude(errorForClaude(block))
                }
              : undefined
          }
        />
      )}
      {dataView && (
        <DataViewer
          command={dataView.command}
          view={dataView.view}
          docked={dataView.docked}
          onCopy={(text) => void copyText(text)}
          onClose={() => {
            setDataView(null)
            termRef.current?.focus()
          }}
        />
      )}
      {blockFilter && (
        <BlockFilter
          command={blockFilter.command}
          output={blockFilter.output}
          onCopy={(text) => void copyText(text)}
          onClose={() => {
            setBlockFilter(null)
            termRef.current?.focus()
          }}
        />
      )}
      {exporting && (
        <BlockExportMenu
          blocks={exporting.blocks}
          anchor={exporting.anchor}
          theme={terminalTheme}
          fontFamily={settings.fontFamily}
          onClose={() => {
            setExporting(null)
            termRef.current?.focus()
          }}
        />
      )}
      {fileCard && (
        <FileCard
          target={fileCard}
          onClose={closeFileCard}
          onPointerEnter={() => fileCardKeepRef.current()}
          onPointerLeave={() => fileCardHideRef.current()}
        />
      )}
      {images && (
        <ImagePreview
          paths={images.paths}
          anchor={images.anchor}
          onClose={() => {
            setImages(null)
            termRef.current?.focus()
          }}
        />
      )}
      {search && active && (
        <SearchBar
          search={search}
          theme={terminalTheme}
          onClose={() => {
            setSearch(null)
            termRef.current?.focus()
          }}
        />
      )}
    </div>
  )
}

/** Esqueleto do prompt enquanto o shell abre: uma linha onde o prompt vai aparecer, na altura da fonte do terminal. */
function ShellStarting({ fontSize }: { fontSize: number }) {
  return (
    <div
      role="status"
      aria-label="Abrindo o shell"
      className="pointer-events-none absolute top-3 left-5 flex items-center gap-[0.6em]"
      style={{ fontSize, height: `${fontSize * 1.2}px` }}
    >
      <SkeletonBar className="h-[0.7em]" width="16em" />
      <SkeletonBar className="h-[1em] w-[0.6em] rounded-[2px]" />
    </div>
  )
}
