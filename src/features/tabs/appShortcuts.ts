import { useEffect, useRef } from 'react'
import type { Profile } from '../../shared/types'
import type { TabMenuAction } from '../context-menu/types'
import { type AppAction, actionFor } from './shortcuts'
import type { Direction } from './splitTree'

/** O que os atalhos do App disparam. */
export interface AppShortcutContext {
  openTab: (kind: 'shell' | 'claude') => void
  /** Ação do menu da aba sobre a aba ativa (duplicar, dividir, mover). */
  tabAction: (action: TabMenuAction) => void
  focusPane: (dir: Direction) => void
  zoomPane: () => void
  toggleBroadcast: () => void
  closeActive: () => void
  cycleTab: (delta: 1 | -1) => void
  /** Ativa a aba pela posição (0 = primeira; -1 = última). */
  activateAt: (index: number) => void
  changeFont: (step: 1 | -1 | 0) => void
  toggleThemes: () => void
  toggleSettings: () => void
  newWindow: () => void
  toggleInbox: () => void
  toggleSessions: () => void
  toggleReview: () => void
  openProblems: () => void
  toggleFullscreen: () => void
  toggleShortcuts: () => void
  togglePalette: () => void
  openWorkflows: () => void
  toggleSidebar: () => void
  collapseSidebar: () => void
  profiles: readonly Profile[]
  profile: Profile
  switchProfile: (id: string) => void
}

const PANE: Partial<Record<AppAction, Direction>> = {
  'focus-left': 'left',
  'focus-right': 'right',
  'focus-up': 'up',
  'focus-down': 'down',
}

const TAB_ACTION: Partial<Record<AppAction, TabMenuAction>> = {
  'duplicate-tab': 'duplicate',
  'split-tab': 'split-new',
  'split-down': 'split-new-down',
  'move-tab-left': 'move-left',
  'move-tab-right': 'move-right',
}

/** Executa um atalho do App. */
export function runAppShortcut(action: AppAction, ctx: AppShortcutContext) {
  const pane = PANE[action]
  if (pane) return ctx.focusPane(pane)
  const tabAction = TAB_ACTION[action]
  if (tabAction) return ctx.tabAction(tabAction)
  switch (action) {
    case 'new-shell':
      return ctx.openTab('shell')
    case 'new-claude':
      return ctx.openTab('claude')
    case 'zoom-pane':
      return ctx.zoomPane()
    case 'broadcast':
      return ctx.toggleBroadcast()
    case 'close-tab':
      return ctx.closeActive()
    case 'next-tab':
      return ctx.cycleTab(1)
    case 'prev-tab':
      return ctx.cycleTab(-1)
    case 'last-tab':
      return ctx.activateAt(-1)
    case 'font-up':
      return ctx.changeFont(1)
    case 'font-down':
      return ctx.changeFont(-1)
    case 'font-reset':
      return ctx.changeFont(0)
    case 'themes':
      return ctx.toggleThemes()
    case 'settings':
      return ctx.toggleSettings()
    case 'new-window':
      return ctx.newWindow()
    case 'inbox':
      return ctx.toggleInbox()
    case 'sessions':
      return ctx.toggleSessions()
    case 'code-review':
      return ctx.toggleReview()
    case 'problems':
      return ctx.openProblems()
    case 'fullscreen':
      return ctx.toggleFullscreen()
    case 'shortcuts':
      return ctx.toggleShortcuts()
    case 'palette':
      return ctx.togglePalette()
    case 'workflows':
      return ctx.openWorkflows()
    case 'toggle-sidebar':
      return ctx.toggleSidebar()
    case 'collapse-sidebar':
      return ctx.collapseSidebar()
    case 'next-profile':
    case 'prev-profile': {
      const { profiles } = ctx
      const step = action === 'next-profile' ? 1 : -1
      const at = profiles.indexOf(ctx.profile)
      return ctx.switchProfile(profiles[(at + step + profiles.length) % profiles.length].id)
    }
    default: {
      if (action.startsWith('profile-')) {
        const target = ctx.profiles[Number(action.slice('profile-'.length)) - 1]
        return target && ctx.switchProfile(target.id)
      }
      if (action.startsWith('tab-')) return ctx.activateAt(Number(action.slice('tab-'.length)) - 1)
    }
  }
}

/** Liga os atalhos do App na janela (na captura, antes do terminal); `ctx` é lido a cada tecla. */
export function useAppShortcuts(ctx: AppShortcutContext): void {
  const ref = useRef(ctx)
  ref.current = ctx
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = actionFor(e)
      if (!action) return
      e.preventDefault()
      runAppShortcut(action, ref.current)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
}
