import { type Dispatch, type MutableRefObject, type SetStateAction, useState } from 'react'
import type { SavedLayout, Settings } from '../../shared/types'
import type { TabsAction, TabsState } from '../tabs/tabs'
import { captureLayout, layoutCommands, openLayoutAction } from './layouts'

interface Options {
  settings: Settings
  setSettings: Dispatch<SetStateAction<Settings>>
  updateSettings: (patch: Partial<Settings>) => void
  state: TabsState
  dispatch: Dispatch<TabsAction>
  cwdOf: (key: number) => string | null | undefined
  /** Comando que cada aba roda no primeiro prompt. */
  initialCommands: MutableRefObject<Map<number, string>>
  setShowSessions: (show: boolean) => void
}

/** Layouts salvos: abas, grupos, divisões e comandos iniciais do perfil, abertos com um clique. */
export function useLayouts(o: Options) {
  const [manager, setManager] = useState<{ open: boolean; saving: boolean }>({ open: false, saving: false })
  const layouts = o.settings.layouts ?? []
  const current = (): SavedLayout | null => {
    const snap = captureLayout(
      o.state,
      '',
      (t) => o.cwdOf(t.key) ?? t.cwd,
      (t) => o.initialCommands.current.get(t.key) ?? '',
    )
    return snap.tabs.length > 0 ? snap : null
  }
  const save = (next: SavedLayout[]) => {
    o.setSettings((s) => ({ ...s, layouts: next }))
    o.updateSettings({ layouts: next })
  }
  const open = (layout: SavedLayout) => {
    for (const [key, command] of layoutCommands(layout, o.state.nextKey)) o.initialCommands.current.set(key, command)
    o.setShowSessions(false)
    o.dispatch(openLayoutAction(layout))
  }
  /** O que a barra e os menus usam (LayoutsContext). */
  const api = {
    layouts,
    onOpen: (index: number) => layouts[index] && open(layouts[index]),
    onManage: () => setManager({ open: true, saving: false }),
  }
  return { manager, setManager, layouts, current, save, open, api }
}
