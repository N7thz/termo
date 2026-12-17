import type { Dispatch, MutableRefObject } from 'react'
import { ipc } from '../../lib/ipc'
import type { Settings } from '../../shared/types'
import type { TerminalActions } from '../context-menu/types'
import type { SessionEntry } from '../sessions/sessionLinks'
import type { Tab, TabsAction, TabsState } from '../tabs/tabs'
import type { OpenTab } from '../tabs/useOpenTab'
import { type CliContext, useCliActions } from './useCliActions'

interface Options {
  stateRef: MutableRefObject<TabsState>
  dispatch: Dispatch<TabsAction>
  openTab: OpenTab
  closeTab: (key: number) => void
  cwdOf: (key: number) => string | null
  tabName: (tab: Tab) => string
  actionsRef: MutableRefObject<Map<number, TerminalActions>>
  initialCommands: MutableRefObject<Map<number, string>>
  sessionEntriesRef: MutableRefObject<SessionEntry[]>
  /** Texto que a aba nova do Claude recebe quando ficar pronta. */
  queuePrompt: (key: number, prompt: string) => void
  setShowSessions: (show: boolean) => void
  settingsRef: MutableRefObject<Settings>
  applySettings: (settings: Settings) => void
  enabled: boolean
}

/** Linha de comando (`termo open/run/claude/tabs/send...`): pedidos vindos do control.rs. */
export function useAppCli(o: Options): CliContext {
  const context: CliContext = {
    state: () => o.stateRef.current,
    tabCwd: o.cwdOf,
    openShell: ({ cwd, shellId, command, splitWith, place }) => {
      if (command) o.initialCommands.current.set(o.stateRef.current.nextKey, command)
      o.setShowSessions(false)
      o.openTab('shell', { cwd, shellId, splitWith, ...place })
    },
    openClaude: (cwd, prompt, place) => {
      if (prompt) o.queuePrompt(o.stateRef.current.nextKey, prompt)
      o.setShowSessions(false)
      o.openTab('claude', { cwd, ...place })
    },
    activate: (key) => o.dispatch({ type: 'activate', key }),
    sessionOf: (key) => {
      const e = o.sessionEntriesRef.current.find((x) => x.key === key)
      return e ? { id: e.sessionId, name: e.name } : null
    },
    close: o.closeTab,
    actions: (key) => o.actionsRef.current.get(key),
    tabName: (key) => {
      const tab = o.stateRef.current.tabs.find((t) => t.key === key)
      return tab ? o.tabName(tab) : ''
    },
    rename: (key, label) => o.dispatch({ type: 'rename', key, label }),
    setNote: (key, note, append) => o.dispatch({ type: 'note', key, note, append }),
    settings: () => o.settingsRef.current,
    applySettings: (patch) => ipc.setSettings(patch).then(o.applySettings),
  }
  useCliActions(context, o.enabled)
  return context
}
