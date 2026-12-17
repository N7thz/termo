import type { Dispatch } from 'react'
import type { Profile } from '../../shared/types'
import type { TabMenuAction } from '../context-menu/types'
import { pinFolder } from '../profiles/profiles'
import { type Tab, type TabsAction, type TabsState, tabsToClose } from './tabs'
import type { OpenTab } from './useOpenTab'

export interface TabActionContext {
  state: TabsState
  dispatch: Dispatch<TabsAction>
  openTab: OpenTab
  closeTab: (key: number) => void
  cwdOf: (key: number) => string | null | undefined
  profile: Profile
  editProfile: (patch: Partial<Profile>) => void
  openNote: (key: number) => void
}

/** As ações do menu do botão direito de uma aba (e dos atalhos que agem na aba ativa). */
export function runTabAction(c: TabActionContext, tab: Tab, action: TabMenuAction) {
  const { state, dispatch, openTab, closeTab, cwdOf } = c
  switch (action) {
    case 'new-shell':
      return openTab('shell')
    case 'new-claude':
      return openTab('claude')
    case 'duplicate':
      return openTab(tab.kind, {
        after: tab.key,
        cwd: cwdOf(tab.key) ?? tab.cwd,
        group: tab.group,
        shellId: tab.shell,
      })
    case 'split-new':
      return openTab('shell', { splitWith: tab.key, cwd: cwdOf(tab.key) ?? tab.cwd })
    case 'split-new-down':
      return openTab('shell', { splitWith: tab.key, splitDir: 'col', cwd: cwdOf(tab.key) ?? tab.cwd })
    case 'split-with-active':
      return state.active != null && dispatch({ type: 'split', key: state.active, with: tab.key })
    case 'unsplit':
      return dispatch({ type: 'unsplit', key: tab.key })
    case 'new-group':
      return dispatch({ type: 'group-create', key: tab.key, name: '' })
    case 'ungroup':
      return dispatch({ type: 'set-group', key: tab.key, group: null })
    case 'pin-folder': {
      const dir = cwdOf(tab.key)
      return dir && c.editProfile({ pinned: pinFolder(c.profile, dir).pinned })
    }
    case 'move-left':
      return dispatch({ type: 'move', key: tab.key, delta: -1 })
    case 'move-right':
      return dispatch({ type: 'move', key: tab.key, delta: 1 })
    case 'close':
      return closeTab(tab.key)
    case 'close-others':
      return tabsToClose(state, tab.key, 'others').forEach(closeTab)
    case 'close-right':
      return tabsToClose(state, tab.key, 'right').forEach(closeTab)
    case 'note':
      return c.openNote(tab.key)
    default:
      if (action.startsWith('split-with:'))
        return dispatch({ type: 'split', key: tab.key, with: Number(action.slice('split-with:'.length)) })
      if (action.startsWith('move-to-group:'))
        return dispatch({ type: 'set-group', key: tab.key, group: action.slice('move-to-group:'.length) })
  }
}
