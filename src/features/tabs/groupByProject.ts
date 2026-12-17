import type { Dispatch } from 'react'
import { ipc } from '../../lib/ipc'
import { accountTopic } from '../claude-account/account'
import type { TabsAction } from './tabs'

/**
 * Agrupa as abas soltas do perfil atual pelo projeto (raiz do git, senão a pasta) de cada uma; com mais de uma
 * conta do Claude, as abas do Claude de cada conta ficam num grupo à parte.
 */
export function groupByProject(
  tabs: readonly { key: number; dir: string }[],
  ptyOf: (key: number) => number | null | undefined,
  dispatch: Dispatch<TabsAction>,
) {
  const keys = tabs.map((t) => t.key)
  const tabAccount = (key: number) => {
    const id = ptyOf(key)
    return id == null ? Promise.resolve(null) : ipc.claudeTabAccount(id).catch(() => null)
  }
  Promise.all([
    ipc.projectNames(tabs.map((t) => t.dir)),
    ipc.claudeAccounts().catch(() => null),
    Promise.all(keys.map(tabAccount)),
  ])
    .then(([names, accounts, tabDirs]) => {
      const topics: Record<number, string> = {}
      names.forEach((n, i) => {
        if (n) topics[keys[i]] = accountTopic(n, accounts, tabDirs[i])
      })
      dispatch({ type: 'group-by', topics })
    })
    .catch((err) => console.error('[termo] agrupar por projeto', err))
}
