import { getCurrentWindow } from '@tauri-apps/api/window'
import { Tabs } from '@ui-sdk/react/tabs'
import { Suspense, useReducer, useRef, useState } from 'react'
import { GlowLayer } from './features/background/GlowLayer'
import { useStartup } from './features/boot/useStartup'
import { useBroadcast } from './features/broadcast/useBroadcast'
import { BrowserPanel } from './features/browser/BrowserPanel'
import { OpenWithMenu } from './features/browser/OpenWithMenu'
import { continueWithToast } from './features/claude-account/handoff'
import { useTabAccounts } from './features/claude-account/useTabAccounts'
import { useAppCli } from './features/cli/useAppCli'
import { runTerminalMenuAction } from './features/context-menu/terminalMenuActions'
import type { TabMenuAction, TerminalActions, TerminalMenuAction } from './features/context-menu/types'
import { LayoutsContext } from './features/layouts/LayoutsContext'
import { useLayouts } from './features/layouts/useLayouts'
import { useBackgroundMemory } from './features/memory/useBackgroundMemory'
import { TabAlert } from './features/notifications/TabAlert'
import { useInbox } from './features/notifications/useInbox'
import { useNotifier } from './features/notifications/useNotifier'
import { appPaletteActions } from './features/palette/appActions'
import { OPEN_PROBLEMS_EVENT } from './features/problems/ProblemsPanel'
import { useProfiles } from './features/profiles/useProfiles'
import { RolesContext } from './features/roles/RolesContext'
import { useRoleAgents } from './features/roles/useRoleAgents'
import { isManagerLaunch } from './features/sessions/manager'
import { useClaudeLaunch } from './features/sessions/useClaudeLaunch'
import { useSendToClaude } from './features/sessions/useSendToClaude'
import { useSessionDirectory } from './features/sessions/useSessionDirectory'
import { useSessionTabs } from './features/sessions/useSessionTabs'
import { useAppearance } from './features/settings/useAppearance'
import { useSaveSettings } from './features/settings/useSaveSettings'
import { useShells } from './features/shell-profiles/useShells'
import { useSshHosts } from './features/shell-profiles/useSshHosts'
import { useAppShortcuts } from './features/tabs/appShortcuts'
import { groupByProject } from './features/tabs/groupByProject'
import { runTabAction, type TabActionContext } from './features/tabs/tabActions'
import { initialTabs, type Tab, tabsReducer, visibleGroups, visibleTabs } from './features/tabs/tabs'
import { useOpenTab } from './features/tabs/useOpenTab'
import { usePanes } from './features/tabs/usePanes'
import { useSessionSave } from './features/tabs/useSessionSave'
import { useTabStatus } from './features/tabs/useTabStatus'
import type { PaneContext } from './features/terminal/TerminalPane'
import { TerminalStage } from './features/terminal/TerminalStage'
import { useTrayActions } from './features/tray/useTrayActions'
import { AppDialogs } from './features/window/AppDialogs'
import { AppScreens } from './features/window/AppScreens'
import { CodeReviewPanel } from './features/window/lazyScreens'
import { TitleBar } from './features/window/TitleBar'
import { useNavigation } from './features/window/useNavigation'
import { focusActiveTerminal, usePanels } from './features/window/usePanels'
import { useWorkflows } from './features/workflows/useWorkflows'
import { tabLabel } from './features/workspace/format'
import { SidebarFrame } from './features/workspace/SidebarFrame'
import { StatusBar } from './features/workspace/StatusBar'
import { TabSidebar } from './features/workspace/TabSidebar'
import { useTaskProgress } from './features/workspace/useTaskProgress'
import { useWorkspace } from './features/workspace/useWorkspace'
import { WorktreeContext } from './features/worktree/WorktreeContext'
import { isInside } from './features/worktree/worktree'
import { ipc } from './lib/ipc'
import { clampFontSize, DEFAULT_SETTINGS } from './shared/settings'
import type { Settings } from './shared/types'

async function toggleFullscreen() {
  const win = getCurrentWindow()
  try {
    await win.setFullscreen(!(await win.isFullscreen()))
  } catch (err) {
    console.error('[termo] falha ao alternar a tela cheia', err)
  }
}

/** A janela principal (`main`) salva e reabre a sessão; as de "Nova janela" (`termo-<n>`) não. */
const IS_MAIN_WINDOW = getCurrentWindow().label === 'main'
/** Pasta pedida para a primeira aba de uma janela nova (`?cwd=`, src-tauri/src/window.rs). */
const WINDOW_CWD = new URLSearchParams(window.location.search).get('cwd')

export function App() {
  const [state, dispatch] = useReducer(tabsReducer, initialTabs)
  const workspace = useWorkspace(state.active)
  const cwdOf = (key: number) => workspace.info(key).cwd
  const activeCwd = state.active == null ? null : (cwdOf(state.active) ?? null)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const stateRef = useRef(state)
  stateRef.current = state
  const [shellName, setShellName] = useState('shell')

  const panels = usePanels()
  const { showSessions, setShowSessions, setShowSettings, setShowThemes } = panels
  const { theme, terminalTheme, diffColors } = useAppearance(settings, panels.previewTheme)
  const { saveSettings, updateSettings } = useSaveSettings(setSettings)
  const notifier = useNotifier(settings.notifications)
  useBackgroundMemory(settings.potatoMode)
  const inbox = useInbox({ persist: IS_MAIN_WINDOW, commandSecs: settings.notifications.commandSecs })
  const installedShells = useShells()
  const sshHosts = useSshHosts()
  const status = useTabStatus(state)
  const { agents } = status
  const { openTab, closeTab, closing } = useOpenTab(dispatch, shellName)
  const { ready, cwd, elevated, pendingLaunch } = useStartup({
    isMain: IS_MAIN_WINDOW,
    windowCwd: WINDOW_CWD,
    dispatch,
    openTab,
    inbox,
    setSettings,
    setShellName,
    setShowSetup: panels.setShowSetup,
    setShowInbox: panels.setShowInbox,
  })
  const { profiles, profile, editProfile, switchProfile, addProfile, deleteProfile } = useProfiles({
    settings,
    setSettings,
    state,
    dispatch,
    openTab,
    ready,
  })
  const tabs = visibleTabs(state)
  const activeTab = tabs.find((t) => t.key === state.active)
  const { keepOutput, outputIdOf } = useSessionSave({ state, cwdOf, settings, ready, isMain: IS_MAIN_WINDOW })
  const activeInfo = workspace.info(state.active)
  const { historyStep, projectName } = useNavigation(state.active, tabs, activeInfo.cwd ?? null, dispatch)
  const layout = settings.layout ?? DEFAULT_SETTINGS.layout
  const panes = usePanes(state, dispatch)

  // Ações do xterm de cada aba, para o menu do botão direito.
  const terminalActions = useRef(new Map<number, TerminalActions>())
  const ptyOf = (key: number) => terminalActions.current.get(key)?.ptyId?.()

  const isClaudeTab = (t: Tab) => t.kind === 'claude' || (agents.get(t.key) ?? 'off') !== 'off'
  const tabName = (t: Tab) => tabLabel(t, shellName, isClaudeTab(t))
  // Só as abas que ainda existem (a aba fechada não avisa que o Claude saiu).
  const tasks = useTaskProgress(
    new Map([...status.claudeSessions].filter(([key]) => state.tabs.some((t) => t.key === key))),
  )
  const tabAccounts = useTabAccounts(
    tabs.filter(isClaudeTab).map((t) => t.key),
    ptyOf,
  )
  const broadcast = useBroadcast(state, isClaudeTab, terminalActions)

  const focusTab = (key: number) => {
    setShowSessions(false)
    dispatch({ type: 'activate', key })
  }
  /** Comando que a aba nova roda no primeiro prompt (pela chave da aba; vem da página de Sessões). */
  const initialCommands = useRef(new Map<number, string>())
  const reviewCwd = state.active != null ? activeCwd : (cwd ?? null)
  const claude = useSendToClaude({
    tabs,
    active: state.active,
    dispatch,
    openTab,
    agents,
    cwdOf,
    defaultCwd: reviewCwd,
    actionsRef: terminalActions,
  })
  const launch = useClaudeLaunch({
    state,
    stateRef,
    actionsRef: terminalActions,
    openTab,
    cwdOf,
    setShowSessions,
    focusTab,
    deliver: claude.deliver,
    ready,
    isMain: IS_MAIN_WINDOW,
    pendingLaunch,
  })
  const sessionEntriesRef = useSessionDirectory(status.claudeSessions, state.tabs, focusTab)
  const { sessionTabs, tabServers, serverAction, board } = useSessionTabs({
    tabs: state.tabs,
    shellName,
    cwdOf,
    agents,
    claudeSessions: status.claudeSessions,
    servers: status.servers,
    actionsRef: terminalActions,
    launches: launch.launches,
    focusTab,
    showSessions,
  })
  const layouts = useLayouts({
    settings,
    setSettings,
    updateSettings,
    state,
    dispatch,
    cwdOf,
    initialCommands,
    setShowSessions,
  })
  const workflows = useWorkflows({ setSettings, updateSettings, active: state.active, actionsRef: terminalActions })
  const cliContext = useAppCli({
    stateRef,
    dispatch,
    openTab,
    closeTab,
    cwdOf,
    tabName,
    actionsRef: terminalActions,
    initialCommands,
    sessionEntriesRef,
    queuePrompt: claude.queue,
    setShowSessions,
    settingsRef,
    applySettings: setSettings,
    enabled: IS_MAIN_WINDOW,
  })

  // ---- Papéis: agentes de .claude/agents (do projeto da aba ativa e do usuário) no menu "nova aba" ----
  const roleAgents = useRoleAgents(activeCwd)
  const rolesApi = {
    agents: roleAgents,
    onOpen: (name: string) =>
      launch.open({
        cwd: activeCwd,
        title: `Claude: ${name}`,
        args: ['--agent', name],
        promptFile: null,
        closeOnExit: false,
      }),
  }
  /** Fecha as abas dentro da cópia e espera os shells soltarem a pasta (o Windows não apaga pasta em uso). */
  const closeTabsIn = async (path: string) => {
    const inside = stateRef.current.tabs.filter((t) => isInside(cwdOf(t.key) ?? t.cwd, path))
    if (inside.length === 0) return
    for (const t of inside) closeTab(t.key)
    await new Promise((resolve) => window.setTimeout(resolve, 1200))
  }

  // Menu da bandeja: "Nova aba" e "Nova aba com Claude Code" chegam aqui.
  useTrayActions((kind) => openTab(kind))

  /** Abre uma aba na pasta e, se houver, roda o comando nela (`claude attach` / `claude --resume`). */
  const openTabWithCommand = (dir: string, command: string | null, label?: string) => {
    const key = state.nextKey
    if (command) initialCommands.current.set(key, command)
    setShowSessions(false)
    openTab('shell', { cwd: dir || undefined })
    // O reducer aplica na ordem: a aba já existe quando o nome chega.
    if (label) dispatch({ type: 'rename', key, label })
  }

  const tabActionContext: TabActionContext = {
    state,
    dispatch,
    openTab,
    closeTab,
    cwdOf,
    profile,
    editProfile,
    openNote: panels.setNoteKey,
  }
  const tabAction = (tab: Tab, action: TabMenuAction) => runTabAction(tabActionContext, tab, action)
  const terminalAction = (key: number, action: TerminalMenuAction) =>
    runTerminalMenuAction(terminalActions.current.get(key), action, {
      newShell: () => openTab('shell'),
      newClaude: () => openTab('claude'),
      openThemes: panels.openThemes,
      openSettings: () => setShowSettings(true),
      close: () => closeTab(key),
    })

  /** Fim do assistente (concluído ou pulado): não volta mais; sem aba aberta, abre a primeira. */
  const finishSetup = () => {
    panels.setShowSetup(false)
    setShowSettings(false)
    void saveSettings({ setupDone: true }).catch(() => undefined)
    const s = settingsRef.current
    if (state.tabs.length === 0) {
      const first = s.profiles?.[0]?.id
      if (first) dispatch({ type: 'switch-profile', profile: first })
      openTab(s.startWithClaude ? 'claude' : 'shell', { profile: first })
    }
    focusActiveTerminal()
  }

  const toggleReview = () => panels.setShowReview((v) => !v)
  const toggleSettings = () => {
    setShowThemes(false)
    setShowSettings((v) => !v)
  }
  useAppShortcuts({
    openTab: (kind) => openTab(kind),
    tabAction: (action) => activeTab && tabAction(activeTab, action),
    focusPane: panes.focusPane,
    zoomPane: panes.zoomPane,
    toggleBroadcast: broadcast.toggle,
    closeActive: () => state.active != null && closeTab(state.active),
    cycleTab: (delta) => dispatch({ type: 'cycle', delta }),
    activateAt: (index) => {
      const tab = tabs.at(index)
      if (tab) dispatch({ type: 'activate', key: tab.key })
    },
    changeFont: (step) =>
      updateSettings({
        fontSize: step === 0 ? DEFAULT_SETTINGS.fontSize : clampFontSize(settingsRef.current.fontSize + step),
      }),
    toggleThemes: () => {
      setShowSettings(false)
      setShowThemes((v) => !v)
    },
    toggleSettings,
    newWindow: () =>
      void ipc
        .newWindow(activeTab ? (cwdOf(activeTab.key) ?? activeTab.cwd) : cwd)
        .catch((err) => console.error('[termo] falha ao abrir a janela', err)),
    toggleInbox: () => panels.setShowInbox((v) => !v),
    toggleSessions: () => {
      setShowThemes(false)
      setShowSessions((v) => !v)
    },
    toggleReview,
    openProblems: () => void window.dispatchEvent(new Event(OPEN_PROBLEMS_EVENT)),
    toggleFullscreen: () => void toggleFullscreen(),
    toggleShortcuts: () => panels.setShowShortcuts((v) => !v),
    togglePalette: () => panels.setShowPalette((v) => !v),
    openWorkflows: () => workflows.open(),
    toggleSidebar: () => updateSettings({ layout: { ...layout, sidebar: !layout.sidebar } }),
    // Com a lateral escondida, o atalho mostra já minimizada.
    collapseSidebar: () =>
      updateSettings({
        layout: { ...layout, sidebar: true, sidebarCollapsed: layout.sidebar ? !layout.sidebarCollapsed : true },
      }),
    profiles,
    profile,
    switchProfile,
  })

  // O painel de revisão fica montado depois da primeira vez (a animação de fechar depende disso), mas o
  // código dele só é carregado quando ele abre.
  const reviewOpened = useRef(false)
  if (panels.showReview) reviewOpened.current = true
  const reviewVersion = activeInfo.git
    ? `${activeInfo.git.added}:${activeInfo.git.removed}:${activeInfo.git.changed}:${activeInfo.git.untracked}`
    : ''

  const paneContext: PaneContext = {
    active: state.active,
    split: panes.split != null,
    dispatch,
    panes,
    status,
    workspace,
    notifier,
    inbox,
    settings,
    terminalTheme,
    shellName,
    cwd,
    profileOf: (tab) => profiles.find((p) => p.id === tab.profile),
    tabName,
    actionsRef: terminalActions,
    initialCommands,
    launches: launch.launches,
    keepOutput,
    outputIdOf,
    forwardInput: broadcast.forward,
    sendToClaude: claude.send,
    onClaudeState: claude.onClaudeState,
    onMenuAction: terminalAction,
  }
  const groups = visibleGroups(state)
  const newTabCwd = activeCwd ?? cwd

  return (
    <LayoutsContext.Provider value={layouts.api}>
      <WorktreeContext.Provider value={panels.openWorktrees}>
        <RolesContext.Provider value={rolesApi}>
          <Tabs
            className="relative isolate flex h-full bg-frame"
            activation="manual"
            value={state.active == null ? null : String(state.active)}
            onValueChange={(value) => value != null && dispatch({ type: 'activate', key: Number(value) })}
          >
            {/* Brilho do tema nas bordas da janela: atrás da lateral, da barra e das frestas em volta do cartão. */}
            <GlowLayer settings={settings.background} theme={theme} />
            {/* Como administrador: borda amarela na janela inteira, por cima de tudo e sem pegar cliques. */}
            {elevated && (
              <div
                aria-hidden
                className="pointer-events-none fixed inset-0 z-[2147483646] border-2 border-(--tone-yellow,var(--text))"
              />
            )}
            <SidebarFrame layout={layout}>
              <TabSidebar
                profiles={profiles}
                profile={profile}
                tabs={tabs}
                shellName={shellName}
                active={state.active}
                info={workspace.info}
                onActivate={(key) => dispatch({ type: 'activate', key })}
                onClose={closeTab}
                onNew={(kind, dir, shellId) => openTab(kind, { cwd: dir, shellId })}
                defaultShell={settings.defaultShell}
                onTabAction={tabAction}
                onSwitchProfile={switchProfile}
                onAddProfile={addProfile}
                onEditProfile={editProfile}
                onDeleteProfile={deleteProfile}
                onUnpin={(dir) => editProfile({ pinned: profile.pinned.filter((d) => d !== dir) })}
                closing={closing}
                renderAlert={(key) => (
                  <TabAlert
                    alert={status.alerts.get(key)}
                    progress={status.progress.get(key)}
                    colors={theme.terminal}
                  />
                )}
                groups={groups}
                onGroupToggle={(id) => dispatch({ type: 'group-toggle', id })}
                onGroupRename={(id, name) => dispatch({ type: 'group-rename', id, name })}
                onRename={(key, label) => dispatch({ type: 'rename', key, label })}
                onGroupDelete={(id) => dispatch({ type: 'group-delete', id })}
                partnerOf={panes.partnerOf}
                broadcasting={broadcast.broadcasting}
                agents={agents}
                accounts={tabAccounts.marks}
                tasks={tasks}
                managers={
                  new Set(tabs.filter((t) => isManagerLaunch(launch.launches.current.get(t.key))).map((t) => t.key))
                }
                servers={status.servers}
                onServerError={(key) => serverAction(key, 'error')}
                marks={board.board.marks}
                onReorder={(key, before, group) => dispatch({ type: 'reorder', key, before, group })}
                collapsed={layout.sidebarCollapsed}
                onToggleCollapsed={() =>
                  updateSettings({ layout: { ...layout, sidebarCollapsed: !layout.sidebarCollapsed } })
                }
                onSplitWith={(key) =>
                  state.active != null &&
                  key !== state.active &&
                  dispatch({ type: 'split', key: state.active, with: key })
                }
                onGroupByProject={() =>
                  groupByProject(
                    tabs.map((t) => ({ key: t.key, dir: cwdOf(t.key) ?? t.cwd ?? profile.cwd ?? cwd ?? '' })),
                    ptyOf,
                    dispatch,
                  )
                }
              />
            </SidebarFrame>
            <div className="flex min-w-0 flex-1 flex-col">
              <TitleBar
                elevated={elevated}
                layout={layout}
                profile={profile}
                onNextProfile={() => switchProfile(profiles[(profiles.indexOf(profile) + 1) % profiles.length].id)}
                tabStrip={{
                  tabs,
                  active: state.active,
                  groups,
                  closing,
                  shellName,
                  agents,
                  broadcasting: broadcast.broadcasting,
                  alerts: status.alerts,
                  progress: status.progress,
                  colors: theme.terminal,
                  partnerOf: panes.partnerOf,
                  isClaudeTab,
                  onAction: tabAction,
                  onClose: closeTab,
                }}
                commandCenter={{
                  project: projectName,
                  open: panels.showPalette,
                  onOpen: () => panels.setShowPalette(true),
                  onBack: historyStep(-1),
                  onForward: historyStep(1),
                }}
                git={activeInfo.git}
                diffColors={diffColors}
                onToggleReview={toggleReview}
                status={{
                  inbox,
                  inboxOpen: panels.showInbox,
                  onInboxOpenChange: panels.setShowInbox,
                  tabExists: (key) => stateRef.current.tabs.some((t) => t.key === key),
                  onOpenTab: (key) => {
                    setShowSettings(false)
                    focusTab(key)
                  },
                  onOpenSessions: () => setShowSessions(true),
                  onToggleSessions: () => setShowSessions((v) => !v),
                  accounts: tabAccounts,
                  activeKey: state.active,
                  activePtyId: () => {
                    const key = stateRef.current.active
                    return key == null ? null : ptyOf(key)
                  },
                  onContinue: (key, dir, mode) => continueWithToast(cliContext, key, dir, mode),
                  usage: settings.usage,
                  onOpenUsageSettings: () => {
                    setShowSessions(false)
                    setShowSettings(true)
                  },
                }}
                actions={{
                  defaultShell: settings.defaultShell,
                  cwd: newTabCwd,
                  onNew: openTab,
                  settingsOpen: panels.showSettings,
                  onToggleSettings: () => {
                    setShowSessions(false)
                    toggleSettings()
                  },
                }}
              />

              <div className={`flex min-h-0 flex-1 gap-2.5 pr-2.5 ${layout.statusBar ? '' : 'pb-2.5'}`}>
                <TerminalStage
                  context={paneContext}
                  settings={settings}
                  allTabs={state.tabs}
                  profileTabs={tabs.length}
                  profileName={profile.name}
                  broadcast={broadcast}
                  newTabCwd={newTabCwd}
                  onNewTab={(kind, shellId, dir) => openTab(kind, { shellId, cwd: dir })}
                >
                  <AppScreens
                    panels={panels}
                    settings={settings}
                    saveSettings={saveSettings}
                    updateSettings={updateSettings}
                    terminal={theme.terminal}
                    onManageWorkflows={() => workflows.setManager({ open: true, draft: null })}
                    onFinishSetup={finishSetup}
                    sessions={{
                      cwd: state.active != null ? cwdOf(state.active) : null,
                      onOpen: openTabWithCommand,
                      onManager: launch.openManager,
                      tabs: sessionTabs,
                      onGoTo: (key) => {
                        if (state.tabs.some((t) => t.key === key)) focusTab(key)
                      },
                      onRecado: launch.sendRecado,
                      data: board,
                    }}
                    viewer={{
                      tabs: state.tabs,
                      active: state.active,
                      fontFamily: settings.fontFamily,
                      colors: diffColors,
                    }}
                  />
                </TerminalStage>
                <BrowserPanel />
                <OpenWithMenu linkApp={settings.linkApp} onChange={(linkApp) => updateSettings({ linkApp })} />
                {reviewOpened.current && (
                  <Suspense fallback={null}>
                    <CodeReviewPanel
                      open={panels.showReview}
                      cwd={reviewCwd}
                      version={reviewVersion}
                      colors={diffColors}
                      fontFamily={settings.fontFamily}
                      onClose={() => panels.setShowReview(false)}
                      onSendToClaude={claude.send}
                    />
                  </Suspense>
                )}
              </div>
              {layout.statusBar && (
                <StatusBar
                  info={activeInfo}
                  kind={activeTab?.kind}
                  shell={activeTab?.shell}
                  shellName={shellName}
                  colors={diffColors}
                  onSearch={() => panels.setShowPalette(true)}
                  searchKeys="Ctrl+Shift+P"
                  onOpenReview={toggleReview}
                  sessions={board.board.totals}
                  onOpenSessions={() => {
                    panels.setSessionsView('arquivos')
                    setShowSessions(true)
                  }}
                  servers={tabServers}
                  onServerTab={focusTab}
                  onServerAction={serverAction}
                  statusItems={settings.statusItems}
                  onStatusCommand={activeTab?.kind === 'shell' ? (command) => workflows.send(command, true) : undefined}
                  onProblemTab={focusTab}
                  onFixProblems={(text, dir) => claude.send(text, true, dir)}
                />
              )}
            </div>
            <AppDialogs
              panels={panels}
              settings={settings}
              updateSettings={updateSettings}
              activeTab={activeTab}
              tabs={tabs}
              onSaveNote={(key, note) => dispatch({ type: 'note', key, note })}
              worktree={{
                cwd: activeCwd,
                onOpenTab: (kind, path, name) => {
                  setShowSessions(false)
                  openTab(kind, { cwd: path, title: kind === 'claude' ? `Claude: ${name}` : name })
                },
                onCloseTabsIn: closeTabsIn,
              }}
              workflows={workflows}
              layouts={layouts}
              palette={{
                tabs: state.tabs,
                active: state.active,
                info: workspace.info,
                onActivateTab: (key) => dispatch({ type: 'activate', key }),
                actions: appPaletteActions({
                  active: state.active,
                  cwd,
                  info: workspace.info,
                  terminal: () => (state.active == null ? undefined : terminalActions.current.get(state.active)),
                  settings,
                  layout,
                  updateSettings,
                  profiles,
                  profile,
                  switchProfile,
                  addProfile,
                  sshHosts,
                  installedShells,
                  savedLayouts: layouts.layouts,
                  openLayout: layouts.open,
                  openLayouts: (saving) => layouts.setManager({ open: true, saving }),
                  openTab,
                  openThemes: panels.openThemes,
                  openWorktrees: panels.openWorktrees,
                  openWorkflows: () => workflows.open(),
                  showSettings: () => setShowSettings(true),
                  showSessions: () => setShowSessions(true),
                  showShortcuts: () => panels.setShowShortcuts(true),
                  showReview: panels.showReview,
                  toggleReview,
                  broadcast: broadcast.on,
                  toggleBroadcast: broadcast.toggle,
                  split: panes.split != null,
                  zoomed: panes.zoomed,
                  zoomPane: panes.zoomPane,
                }),
              }}
            />
          </Tabs>
        </RolesContext.Provider>
      </WorktreeContext.Provider>
    </LayoutsContext.Provider>
  )
}
