import { ipc } from '../../lib/ipc'
import type { Profile, SavedLayout, SessionKind, Settings } from '../../shared/types'
import { requestNextBackground } from '../background/BackgroundLayer'
import { isBackgroundActive } from '../background/background'
import { installCliOnPath } from '../cli/useCliActions'
import type { TerminalActions } from '../context-menu/types'
import { pickFolder } from '../folder-picker/pickFolder'
import { OPEN_PORTS_EVENT } from '../ports/tabs'
import { OPEN_PROBLEMS_EVENT } from '../problems/ProblemsPanel'
import { keysFor } from '../tabs/shortcuts'
import { requestUpdateCheck } from '../updater/UpdateButton'
import type { TabInfo } from '../workspace/useWorkspace'
import type { PaletteAction } from './CommandPalette'

/** O que as ações da paleta usam do App: estado de agora e o que cada ação dispara. */
export interface AppPaletteContext {
  active: number | null
  cwd: string | null | undefined
  info: (key: number | null) => TabInfo
  /** Ações do terminal da aba ativa. */
  terminal: () => TerminalActions | undefined
  settings: Settings
  layout: Settings['layout']
  updateSettings: (patch: Partial<Settings>) => void
  profiles: readonly Profile[]
  profile: Profile
  switchProfile: (id: string) => void
  addProfile: () => void
  sshHosts: readonly string[]
  installedShells: readonly { id: string; label: string }[]
  savedLayouts: readonly SavedLayout[]
  openLayout: (layout: SavedLayout) => void
  openLayouts: (saving: boolean) => void
  openTab: (kind: SessionKind, opts?: { shellId?: string; cwd?: string }) => void
  openThemes: () => void
  openWorktrees: () => void
  openWorkflows: () => void
  showSettings: () => void
  showSessions: () => void
  showShortcuts: () => void
  showReview: boolean
  toggleReview: () => void
  broadcast: boolean
  toggleBroadcast: () => void
  /** Há tela dividida na aba ativa. */
  split: boolean
  zoomed: boolean
  zoomPane: () => void
}

/** Ações do App na paleta (Ctrl+Shift+P): abas, telas, layouts, perfis e as do terminal da aba ativa. */
export function appPaletteActions(ctx: AppPaletteContext): PaletteAction[] {
  const {
    active,
    cwd,
    info,
    terminal,
    settings,
    layout,
    updateSettings,
    profiles,
    profile,
    switchProfile,
    addProfile,
    sshHosts,
    installedShells,
    savedLayouts,
    openLayout,
    openLayouts,
    openTab,
    openThemes,
    openWorktrees,
    openWorkflows,
    showSettings,
    showSessions,
    showShortcuts,
    showReview,
    toggleReview,
    broadcast,
    toggleBroadcast,
    split,
    zoomed,
    zoomPane,
  } = ctx
  return [
    {
      id: 'ports',
      label: 'Portas em escuta (processos, abrir, encerrar)',
      run: () => {
        if (!layout.statusBar) updateSettings({ layout: { ...layout, statusBar: true } })
        window.setTimeout(() => window.dispatchEvent(new Event(OPEN_PORTS_EVENT)), 80)
      },
    },
    { id: 'new-shell', label: 'Nova aba', keys: keysFor('new-shell'), run: () => openTab('shell') },
    {
      id: 'new-claude',
      label: 'Nova aba com Claude Code',
      keys: keysFor('new-claude'),
      run: () => openTab('claude'),
    },
    {
      id: 'new-claude-in',
      label: 'Claude Code em outra pasta…',
      run: () =>
        void pickFolder('Abrir o Claude Code em…', active == null ? cwd : (info(active).cwd ?? cwd)).then(
          (dir) => dir && openTab('claude', { cwd: dir }),
        ),
    },
    {
      id: 'worktree',
      label: 'Claude Code numa cópia isolada (worktree)',
      run: openWorktrees,
    },
    { id: 'install-cli', label: 'Instalar o comando termo no PATH', run: () => void installCliOnPath() },
    // Um item por shell instalado: "Nova aba: Prompt de Comando", "Nova aba: Ubuntu (WSL)"...
    ...sshHosts.map((host) => ({
      id: `new-ssh-${host}`,
      label: `Nova aba SSH: ${host}`,
      run: () => openTab('shell', { shellId: `ssh:${host}` }),
    })),
    ...installedShells.map((s) => ({
      id: `new-shell-${s.id}`,
      label: `Nova aba: ${s.label}`,
      run: () => openTab('shell', { shellId: s.id }),
    })),
    { id: 'themes', label: 'Temas', keys: keysFor('themes'), run: openThemes },
    { id: 'settings', label: 'Configurações', keys: keysFor('settings'), run: showSettings },
    { id: 'check-update', label: 'Verificar atualizações', run: requestUpdateCheck },
    {
      id: 'copy-mode',
      label: 'Modo de cópia: selecionar a saída pelo teclado',
      keys: 'mod+shift+x',
      run: () => requestAnimationFrame(() => terminal()?.copyMode?.()),
    },
    ...(
      [
        ['toggle', 'Marcadores: marcar ou desmarcar a última linha da saída', 'mod+alt+k'],
        ['next', 'Marcadores: ir ao próximo', 'mod+alt+l'],
        ['prev', 'Marcadores: ir ao anterior', 'mod+alt+j'],
        ['clear', 'Marcadores: limpar os desta aba', undefined],
      ] as const
    ).map(([op, label, keys]) => ({
      id: `bookmark-${op}`,
      label,
      keys,
      run: () => requestAnimationFrame(() => terminal()?.bookmark?.(op)),
    })),
    {
      id: 'quick-select',
      label: 'Seleção rápida: copiar URL, caminho, hash ou número da tela',
      keys: 'mod+shift+space',
      // A paleta fecha antes e devolve o foco; o rAF espera isso para os rótulos ficarem com o teclado.
      run: () => requestAnimationFrame(() => terminal()?.quickSelect?.()),
    },
    {
      id: 'new-window',
      label: 'Nova janela',
      keys: keysFor('new-window'),
      run: () => void ipc.newWindow(active != null ? info(active).cwd : cwd),
    },
    {
      id: 'code-review',
      label: showReview ? 'Fechar a revisão de código' : 'Revisão de código',
      keys: keysFor('code-review'),
      run: toggleReview,
    },
    {
      id: 'problems',
      label: 'Problemas: erros e avisos da saída das abas',
      keys: keysFor('problems'),
      // Depois de a paleta fechar: o painel abre preso ao botão da barra inferior.
      run: () => window.setTimeout(() => window.dispatchEvent(new Event(OPEN_PROBLEMS_EVENT)), 0),
    },
    {
      id: 'sessions',
      label: 'Sessões do Claude Code',
      keys: keysFor('sessions'),
      run: showSessions,
    },
    {
      id: 'sidebar',
      label: layout.sidebar ? 'Ocultar abas na lateral' : 'Mostrar abas na lateral',
      keys: keysFor('toggle-sidebar'),
      run: () => updateSettings({ layout: { ...layout, sidebar: !layout.sidebar } }),
    },
    {
      id: 'collapse-sidebar',
      label: layout.sidebarCollapsed ? 'Expandir a lateral' : 'Minimizar a lateral',
      keys: keysFor('collapse-sidebar'),
      run: () =>
        updateSettings({
          layout: { ...layout, sidebar: true, sidebarCollapsed: !layout.sidebarCollapsed },
        }),
    },
    {
      id: 'broadcast',
      label: broadcast ? 'Parar de digitar em vários painéis' : 'Digitar em vários painéis (grupo ou tela dividida)',
      keys: keysFor('broadcast'),
      run: toggleBroadcast,
    },
    ...(split
      ? [
          {
            id: 'zoom-pane',
            label: zoomed ? 'Voltar aos dois painéis' : 'Ampliar o painel atual',
            keys: keysFor('zoom-pane'),
            run: zoomPane,
          },
        ]
      : []),
    { id: 'layouts', label: 'Layouts salvos', run: () => openLayouts(false) },
    {
      id: 'layout-save',
      label: 'Salvar o layout atual (abas, grupos e divisões)',
      run: () => openLayouts(true),
    },
    ...savedLayouts.map((l, i) => ({
      id: `layout-${i}`,
      label: `Abrir layout: ${l.name}`,
      run: () => openLayout(l),
    })),
    {
      id: 'shortcuts',
      label: 'Atalhos de teclado',
      keys: keysFor('shortcuts'),
      run: showShortcuts,
    },
    ...(isBackgroundActive(settings.background) && settings.background.images.length > 1
      ? [{ id: 'background-next', label: 'Próxima imagem de fundo', run: requestNextBackground }]
      : []),
    {
      id: 'workflows',
      label: 'Workflows (comandos salvos)',
      keys: keysFor('workflows'),
      run: openWorkflows,
    },
    ...profiles
      .filter((p) => p.id !== profile.id)
      .map((p) => ({
        id: `profile-${p.id}`,
        label: `Trocar para o perfil ${p.name}`,
        run: () => switchProfile(p.id),
      })),
    { id: 'new-profile', label: 'Novo perfil', run: addProfile },
  ]
}
