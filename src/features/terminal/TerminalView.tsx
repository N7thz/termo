import type { FitAddon } from '@xterm/addon-fit'
import type { SearchAddon } from '@xterm/addon-search'
import type { Terminal } from '@xterm/xterm'
import { useEffect, useRef, useState } from 'react'
import { copyText } from '../../lib/clipboard'
import { ipc } from '../../lib/ipc'
import { afterKey } from '../agent-status/agentState'
import { AttachmentStrip } from '../attachments/AttachmentStrip'
import { PathSuggestions } from '../autocomplete/PathSuggestions'
import { ShellIntegration } from '../autocomplete/shellIntegration'
import { blocksForClaude, errorForClaude } from '../blocks/blockExport'
import { CommandBlocks, SAVE_WORKFLOW_EVENT } from '../blocks/commandBlocks'
import { FileCard } from '../files/FileCard'
import { SearchBar } from '../highlights/SearchBar'
import { TerminalHighlights } from '../highlights/terminalHighlights'
import { HistorySearch } from '../history-search/HistorySearch'
import { CommandLog } from '../history-search/history'
import { InputEditor } from '../input/InputEditor'
import type { NodeInfo } from '../node-version/types'
import { watchCommands } from '../notifications/notifications'
import { problemReporter } from '../problems/terminalProblems'
import { attachScrollback } from '../scrollback/scrollback'
import { registerSessionLinks } from '../sessions/sessionLinks'
import { terminalFontSize } from '../settings/interfaceSize'
import { MODE_TONE, modeOf } from '../shell-profiles/modes'
import { BlockPanels } from './BlockPanels'
import { BottomBar } from './BottomBar'
import { attachBookmarks, type BookmarkOp } from './bookmarkControls'
import { createTerminal, loadLigatures } from './createTerminal'
import { refreshLinksOnChange } from './lineLinks'
import { programCopiedNote, type ShellFamily, shellFamilyOf } from './notes'
import { attachProgramOsc } from './programOsc'
import { createPty, startSession } from './ptySession'
import { ShellStarting } from './ShellStarting'
import { asTypedLines } from './shellInput'
import { TerminalLayers } from './TerminalLayers'
import { terminalActions } from './terminalActions'
import { handleTerminalKey, paneShortcut } from './terminalKeys'
import type { TerminalCallbacks, TerminalViewProps } from './terminalProps'
import { highlightColors, LINE_HEIGHT } from './theme'
import { useAgent } from './useAgent'
import { useAttachments } from './useAttachments'
import { useBlockPanels } from './useBlockPanels'
import { useFileCard } from './useFileCard'
import { useQuickLayers } from './useQuickLayers'
import { useScrollLayers } from './useScrollLayers'
import { useServer } from './useServer'
import { useShellInput } from './useShellInput'
import { useSuggestions } from './useSuggestions'
import { useTerminalAppearance } from './useTerminalAppearance'
import { attachWebgl } from './webgl'

export function TerminalView(props: TerminalViewProps) {
  const {
    kind,
    shell: shellProfile,
    active,
    visible = active,
    onFocus,
    settings,
    terminalTheme,
    cwd,
    onClaudeSession,
    outputId,
    restoreOutput,
    git = null,
    initialCommand,
    launch,
    onInput,
    onFixWithClaude,
  } = props
  const wrapRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const visibleRef = useRef(visible)
  /** Dá (ou renova no pool) o WebGL deste terminal; definido junto com o terminal. */
  const attachWebglRef = useRef<() => void>(() => undefined)
  const cwdRef = useRef<string | null>(null)
  const highlightsRef = useRef<TerminalHighlights | null>(null)
  const refreshDimRef = useRef<() => void>(() => {})
  const [search, setSearch] = useState<SearchAddon | null>(null)
  const openSearchRef = useRef<() => void>(() => {})
  /** Marcadores: marcar a linha e pular entre eles. */
  const bookmarkRef = useRef<(op: BookmarkOp) => void>(() => {})
  /** Manda bytes ao pty (definido quando a sessão abre). */
  const sendRef = useRef<(data: string) => void>(() => {})
  // Editor de entrada: prompt ocioso (depois do 133;B), buffer alternativo (vim, less) e processo encerrado escondem a caixa.
  const [idle, setIdle] = useState(false)
  const [altBuffer, setAltBuffer] = useState(false)
  const [dead, setDead] = useState(false)
  /** Shell abrindo (nada escrito ainda): mostra o esqueleto do prompt. Sessão restaurada já tem texto na tela. */
  const [starting, setStarting] = useState(!restoreOutput)
  // Linha de contexto (Node, pasta, branch): pasta e node vêm do prompt.
  const [shellCwd, setShellCwd] = useState<string | null>(null)
  const [shellFamily, setShellFamily] = useState<ShellFamily>('pwsh')
  const [node, setNode] = useState<NodeInfo | null>(null)

  // Callbacks mudam a cada render; a ref evita recriar o terminal.
  const cbRef = useRef<TerminalCallbacks>(props)
  cbRef.current = props
  // Opções lidas pelos handlers do xterm, que vivem enquanto o terminal vive.
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const activeRef = useRef(active)
  activeRef.current = active
  const kindRef = useRef(kind)
  kindRef.current = kind
  const shellFamilyRef = useRef(shellFamily)
  shellFamilyRef.current = shellFamily
  const onClaudeSessionRef = useRef(onClaudeSession)
  onClaudeSessionRef.current = onClaudeSession

  const agent = useAgent({
    kind,
    visible,
    onAgent: (state) => cbRef.current.onAgent?.(state),
    onClaudeSessionRef,
  })
  const { isShell, claudeRunning, claudeRef } = agent
  const showEditor = settings.inputEditor && isShell && idle && !altBuffer && !dead
  const showEditorRef = useRef(showEditor)
  showEditorRef.current = showEditor

  const input = useShellInput(showEditorRef)
  input.historyReadyRef.current = settings.historySearch && isShell && idle && !altBuffer && !dead
  const suggest = useSuggestions()
  const fileCard = useFileCard()
  const quickLayers = useQuickLayers()
  const scrollLayers = useScrollLayers()
  const attachments = useAttachments()
  const panels = useBlockPanels()
  const server = useServer({ ptyId: agent.ptyId, sendRef, termRef })

  const focusTerminal = () => termRef.current?.focus()
  /** O teclado volta para a caixa de entrada, se ela está aberta, ou para o xterm. */
  const refocus = () => {
    if (showEditorRef.current) input.inputRef.current?.focus()
    else termRef.current?.focus()
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: o terminal é criado uma vez por aba; a fonte é tratada no useTerminalAppearance
  useEffect(() => {
    const host = hostRef.current
    const wrap = wrapRef.current
    if (!host || !wrap) return
    let pendingCommand = initialCommand ?? null
    const pty = createPty()
    sendRef.current = (data) => pty.send(data)

    const { term, fit, searchAddon, wrappedUrls } = createTerminal(host, settings, terminalTheme)
    termRef.current = term
    fitRef.current = fit
    // Progresso, avisos e copiar mandados pelos programas (OSC 9;4, 9, 777 e 52).
    const programOsc = attachProgramOsc(term, {
      onProgress: (p) => cbRef.current.onProgress?.(p),
      onNotice: (title, body) => cbRef.current.onProgramNotice?.(title, body),
      // Só a aba ativa, com a janela em foco, troca a área de transferência, e sempre com um aviso: um
      // `cat` ou uma aba em segundo plano não podem pôr um comando ali sem a pessoa ver (o Ctrl+V seguinte o rodaria).
      onCopy: (text) => {
        if (!activeRef.current || !document.hasFocus()) return
        void ipc.writeClipboard(text).then(
          () => quickLayers.setQuickNote(programCopiedNote(text)),
          () => undefined,
        )
      },
      allow: () => ({
        clipboard: settingsRef.current.oscClipboard,
        notifications: settingsRef.current.oscNotifications,
      }),
    })

    let serverWatch: ReturnType<typeof server.attach> | null = null
    const shell: ShellIntegration = new ShellIntegration(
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
          .then(
            (info) => !pty.disposed && setNode((cur) => (JSON.stringify(cur) === JSON.stringify(info) ? cur : info)),
          )
          .catch(() => undefined)
      },
      (idle) => {
        setIdle(idle)
        agent.shellIdleRef.current = idle
        if (idle) {
          agent.setPromptSeen(true)
          // O prompt voltou: o claude saiu, mesmo sem o hook do SessionEnd (fechado à força, caiu). A barra
          // do Claude sai, e os botões dela não digitam mais `/model` e Shift+Tab no shell.
          if (agent.agentStateRef.current != null && agent.agentStateRef.current !== 'off') agent.apply('off')
          serverWatch?.watch.promptReady()
        }
        // Primeiro prompt: roda o comando pedido na abertura da aba (uma vez só).
        if (idle && pendingCommand) {
          const command = pendingCommand
          pendingCommand = null
          window.setTimeout(() => input.runRef.current(command), 50)
        }
      },
    )
    serverWatch = server.attach({
      term,
      onServer: (info) => cbRef.current.onServer?.(info),
      onRestart: (command) => window.setTimeout(() => input.runRef.current(command), 50),
      cwd: () => shell.cwd ?? cwdRef.current ?? null,
    })
    // Comandos desta aba com a pasta em que rodaram: alimentam a busca no histórico (Ctrl+R).
    const log = new CommandLog(term, () => shell.cwd)
    input.commandLog.current = log.commands
    // Duração de cada comando, para o aviso do Windows de comando longo.
    const timer = watchCommands(term, (cmd) => cbRef.current.onCommandEnd?.(cmd))
    // Guarda o fim da saída para a próxima abertura (só abas de shell, com a opção ligada).
    const scroll = outputId ? attachScrollback(term, outputId) : null
    // Painel de Problemas: os erros e avisos que a saída de cada comando mostrou.
    const problems = problemReporter(term, (g) => cbRef.current.onProblems?.(g))
    // Blocos por comando: barra de status na margem, duração e copiar/explicar na linha do prompt.
    const blocks = new CommandBlocks(term, {
      ...panels.blockCallbacks({ term, wrap, shellCwd: () => shell.cwd, settingsRef }),
      finished: problems.finished,
      copy: (text) => void copyText(text),
      dimOld: () => settingsRef.current.dimOldBlocks,
      failColor: () => term.options.theme?.red ?? term.options.theme?.foreground ?? 'red',
      cwd: () => shell.cwd,
      saveWorkflow: (command) => window.dispatchEvent(new CustomEvent(SAVE_WORKFLOW_EVENT, { detail: { command } })),
      findImages: (dir, candidates) => ipc.imageExisting(dir, candidates),
      sendToClaude: (list) => cbRef.current.onSendToClaude?.(blocksForClaude(list)),
      fixWithClaude: (block) => cbRef.current.onFixWithClaude?.(errorForClaude(block)),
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
    const disposeScrollLayers = scrollLayers.attach({ term, wrap, blocks, settingsRef, kindRef, claudeRef })
    // Antes dos destaques: no mesmo lugar, o id de uma sessão ganha do link de hash do git.
    const sessionLinks = registerSessionLinks(term)
    const linkRefresh = refreshLinksOnChange(term)
    const card = fileCard.attach({
      term,
      wrap,
      shellCwd: () => shell.cwd,
      tabCwd: cwd,
      claudeRunning: () => claudeRef.current,
      ptyId: () => pty.id,
    })
    const highlights = new TerminalHighlights(term, {
      settings: settings.highlights,
      colors: highlightColors(terminalTheme),
      cwd: () => shell.cwd ?? cwd ?? null,
      onSeverity: (s) => cbRef.current.onSeverity?.(s),
      // Só a saída do processo desta aba: o texto restaurado da última vez não dispara gatilho.
      onTrigger: (hit) => pty.id != null && cbRef.current.onTrigger?.(hit),
      onFileHover: card.hover,
      onFileLeave: card.leave,
      onErrorInfo: (text, severity) => panels.showError(text, severity, shell.cwd ?? cwd ?? null),
    })
    highlightsRef.current = highlights
    openSearchRef.current = () => setSearch(searchAddon)

    // Modo batata: renderizador DOM (sem atlas de texturas do WebGL) e sem ligaduras (lê a fonte inteira).
    if (!settings.potatoMode) loadLigatures(term)
    const disposeWebgl = settings.potatoMode
      ? () => undefined
      : attachWebgl(term, {
          visibleRef,
          attachRef: attachWebglRef,
          disposed: () => pty.disposed,
        })

    quickLayers.attach(term, wrap)
    const bookmarks = attachBookmarks(term, wrap)
    bookmarkRef.current = bookmarks.run
    const clipboard = attachments.attach({
      term,
      wrap,
      pty,
      showEditorRef,
      editorApi: input.editorApi,
      inputRef: input.inputRef,
      activeRef,
      claudeRef,
      shellFamilyRef,
    })

    // Sugestões de pasta e o que escreve na linha do shell.
    const suggestions = suggest.attach({
      term,
      wrap,
      shell,
      send: pty.send,
      family: () => shellFamilyRef.current,
      disposed: () => pty.disposed,
    })
    input.attach({ term, shell, send: pty.send, hide: suggestions.hide })

    /** Uma linha foi enviada ao shell. */
    const submitted = () => {
      shell.commandSubmitted()
      suggestions.hide()
      attachments.clear()
    }

    cbRef.current.onActions?.(
      terminalActions({
        term,
        pty,
        blocks,
        copy: clipboard.copySelection,
        paste: clipboard.pasteClipboard,
        find: () => openSearchRef.current(),
        quickSelect: () => quickLayers.openQuickRef.current(),
        copyMode: () => quickLayers.openCopyModeRef.current(),
        openSelectionAsFile: () => fileCard.openSelectionRef.current(),
        menuOpenChange: card.menuOpenChange,
        bookmark: (op) => bookmarkRef.current(op),
        bookmarkCount: bookmarks.count,
        command: (text, run) => input.putCommandRef.current(text, run),
        fixWithClaude: (text) => cbRef.current.onFixWithClaude?.(text),
        server: (action) => server.actionRef.current(action),
        submitted,
      }),
    )

    // Copiar/colar pela área de transferência do sistema (via Rust); atalhos do app não vão ao shell.
    term.attachCustomKeyEventHandler((e) =>
      handleTerminalKey(e, {
        term,
        pty,
        blocks,
        kindRef,
        claudeRef,
        pastingRef: attachments.pastingRef,
        historyReadyRef: input.historyReadyRef,
        suggestionsRef: suggest.suggestionsRef,
        openHistory: () => input.openHistoryRef.current(),
        openSearch: () => openSearchRef.current(),
        pick: (item) => suggest.pickRef.current(item),
        dismiss: () => suggest.dismissRef.current(),
        focusSuggestions: () => wrap.querySelector<HTMLElement>('[data-slot="listbox-item"]')?.focus(),
        copy: clipboard.copySelection,
        paste: clipboard.pasteClipboard,
      }),
    )

    term.onData((data) => {
      if (pty.exited) return cbRef.current.onClose()
      if (data.includes('\r')) submitted()
      if (data.includes('\x03')) serverWatch?.watch.noteInterrupt()
      pty.send(data)
      // Respondeu o pedido de permissão ou interrompeu o turno: os hooks não avisam esses dois casos.
      const keyed = afterKey(agent.agentStateRef.current, data)
      if (keyed) agent.apply(keyed)
      cbRef.current.onInput?.(data)
    })
    term.onWriteParsed(suggestions.refresh)
    term.onResize(({ cols, rows }) => {
      if (pty.id != null && !pty.exited) void ipc.resize(pty.id, cols, rows).catch(() => undefined)
    })
    term.onTitleChange((t) => cbRef.current.onTitle(t))

    const ro = new ResizeObserver(() => {
      if (host.offsetWidth > 0) fit.fit()
    })
    ro.observe(host)

    void startSession({
      pty,
      term,
      fit,
      highlights,
      scroll,
      restoreOutput,
      fontSize: settings.fontSize,
      session: { kind, cwd, shell: shellProfile, launch },
      onStarted: () => setStarting(false),
      onAgent: (state) => {
        // Estado atrasado de um claude que já saiu (o shell está no prompt): não traz a barra de volta.
        if (agent.shellIdleRef.current && state !== 'off') return
        agent.apply(state)
      },
      onExit: () => {
        setDead(true)
        suggestions.hide()
        cbRef.current.onProgress?.(null)
        // Sessão aberta pelo coord: a aba some junto com o claude (ou com o fechar-sessao.ps1).
        if (!launch?.closeOnExit) return false
        cbRef.current.onClose()
        return true
      },
      onOpened: (res) => {
        agent.setPtyId(res.id)
        if (res.kind !== kind) cbRef.current.onKind(res.kind)
        setShellFamily(shellFamilyOf(res.shell))
        cbRef.current.onShell?.(res.shell)
      },
      onFail: () => setStarting(false),
    })

    return () => {
      pty.disposed = true
      suggestions.dispose()
      disposeScrollLayers()
      ro.disconnect()
      clipboard.dispose()
      if (pty.id != null) void ipc.kill(pty.id).catch(() => undefined)
      highlights.dispose()
      sessionLinks.dispose()
      linkRefresh.dispose()
      wrappedUrls.dispose()
      highlightsRef.current = null
      cbRef.current.onActions?.(null)
      blocks.dispose()
      card.dispose()
      problems.dispose()
      bookmarks.dispose()
      log.dispose()
      serverWatch?.dispose()
      timer.dispose()
      scroll?.dispose()
      shell.dispose()
      programOsc.dispose()
      cbRef.current.onProgress?.(null)
      disposeWebgl()
      term.dispose()
    }
  }, [])

  // Ao aparecer, o terminal volta (ou vai para a frente) no pool de WebGL.
  useEffect(() => {
    visibleRef.current = visible
    if (visible) attachWebglRef.current()
  }, [visible])

  useTerminalAppearance({
    termRef,
    fitRef,
    highlightsRef,
    updateStickyRef: scrollLayers.updateStickyRef,
    refreshDimRef,
    settings,
    terminalTheme,
  })

  // Marcadores, seleção rápida e modo de cópia, do xterm ou do editor de entrada (captura antes deles).
  // biome-ignore lint/correctness/useExhaustiveDependencies: só lê refs, registra uma vez
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const onKey = (e: KeyboardEvent) => {
      const op = paneShortcut(e)
      if (!op) return
      e.preventDefault()
      e.stopPropagation()
      if (op === 'quick') quickLayers.openQuickRef.current()
      else if (op === 'copy-mode') quickLayers.openCopyModeRef.current()
      else bookmarkRef.current(op)
    }
    wrap.addEventListener('keydown', onKey, true)
    return () => wrap.removeEventListener('keydown', onKey, true)
  }, [])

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

  // biome-ignore lint/correctness/useExhaustiveDependencies: só quando a aba vira a ativa
  useEffect(() => {
    if (!active) return
    requestAnimationFrame(() => {
      fitRef.current?.fit()
      refocus()
    })
  }, [active])

  // A caixa aparece (prompt ocioso): ela recebe o teclado. Quando some, o foco já foi para o xterm no Enter.
  useEffect(() => {
    if (showEditor && active) input.inputRef.current?.focus()
  }, [showEditor, active, input.inputRef])

  const fontSize = terminalFontSize(settings.fontSize, settings.interfaceSize)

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
      {starting && <ShellStarting fontSize={fontSize} />}
      <TerminalLayers
        termRef={termRef}
        altBuffer={altBuffer}
        scroll={scrollLayers}
        quickLayers={quickLayers}
        fontFamily={settings.fontFamily}
        fontSize={fontSize}
        onRefocus={refocus}
        onInsert={(text) => attachments.insertTextRef.current(text)}
      />
      {/* Tela dividida: o painel sem o foco fica apagado; o clique passa e o foca. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 bg-bg [transition:opacity_180ms_ease-out] motion-reduce:transition-none ${
          settings.dimInactivePane && visible && !active ? 'opacity-40' : 'opacity-0'
        }`}
      />
      <PathSuggestions
        items={suggest.suggestions}
        position={suggest.position}
        onPick={(item) => suggest.pickRef.current(item)}
        onDismiss={() => suggest.dismissRef.current()}
      />
      {!dead && (
        <AttachmentStrip
          items={attachments.attachments}
          error={attachments.attachError}
          pasting={attachments.pasting}
          onDismiss={attachments.remove}
          onDismissError={attachments.dismissError}
        />
      )}
      {attachments.dropping && active && !dead && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-2 grid place-items-center rounded-[12px] border-2 border-dashed border-accent bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] text-[13px] text-text"
        >
          <span className="rounded-md bg-surface px-2.5 py-1 shadow-tip">Solte para inserir o caminho</span>
        </div>
      )}
      {!dead && (
        <BottomBar
          claudeRunning={claudeRunning}
          showShellBar={isShell && !altBuffer}
          ptyId={agent.ptyId}
          agentState={agent.agentState}
          cwd={cwd ?? null}
          shellCwd={shellCwd}
          git={git}
          node={node}
          idle={idle}
          family={shellFamily}
          server={server.server}
          theme={terminalTheme}
          fontFamily={settings.fontFamily}
          fontSize={fontSize}
          visible={visible}
          onSend={(data) => sendRef.current(data)}
          onFocusTerminal={focusTerminal}
          onServerAction={server.action}
          onRun={(command) => input.runRef.current(command)}
        />
      )}
      {settings.inputEditor && isShell && (
        <InputEditor
          open={showEditor}
          theme={terminalTheme}
          fontFamily={settings.fontFamily}
          fontSize={fontSize}
          inputRef={input.inputRef}
          history={input.historyRef}
          cwd={() => cwdRef.current}
          onSubmit={(text) => {
            attachments.clear()
            input.submitRef.current(text)
            onInput?.(asTypedLines(text))
          }}
          onEscape={focusTerminal}
          onClear={() => input.clearRef.current()}
          onSearchHistory={settings.historySearch ? () => input.openHistoryRef.current() : undefined}
          api={input.editorApi}
        />
      )}
      {input.historySearch && (
        <HistorySearch
          fontFamily={settings.fontFamily}
          fontSize={fontSize}
          initialQuery={input.historySearch.query}
          cwd={shellCwd}
          session={() => input.commandLog.current}
          onPick={(command, run) => {
            input.setHistorySearch(null)
            input.putCommandRef.current(command, run)
          }}
          onClose={() => {
            input.setHistorySearch(null)
            refocus()
          }}
        />
      )}
      <BlockPanels
        panels={panels}
        theme={terminalTheme}
        fontFamily={settings.fontFamily}
        onFocusTerminal={focusTerminal}
        onRun={(command) => input.runRef.current(command)}
        onFixWithClaude={onFixWithClaude}
      >
        {fileCard.fileCard && (
          <FileCard
            target={fileCard.fileCard}
            onClose={fileCard.close}
            onPointerEnter={() => fileCard.keepRef.current()}
            onPointerLeave={() => fileCard.hideRef.current()}
          />
        )}
      </BlockPanels>
      {search && active && (
        <SearchBar
          search={search}
          theme={terminalTheme}
          onClose={() => {
            setSearch(null)
            focusTerminal()
          }}
        />
      )}
    </div>
  )
}
