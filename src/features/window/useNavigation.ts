import { type Dispatch, useEffect, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { emptyHistory, step, type TabHistory, visit } from '../tabs/history'
import type { Tab, TabsAction } from '../tabs/tabs'

/** Voltar/avançar da barra de título (as abas ativadas, em ordem) e o nome do projeto da aba ativa. */
export function useNavigation(active: number | null, tabs: Tab[], dir: string | null, dispatch: Dispatch<TabsAction>) {
  // O passo pelas setas não entra de novo no histórico.
  const [history, setHistory] = useState<TabHistory>(emptyHistory)
  useEffect(() => {
    if (active != null) setHistory((h) => visit(h, active))
  }, [active])
  const tabAlive = (key: number) => tabs.some((t) => t.key === key)
  const historyStep = (direction: -1 | 1) => {
    const next = step(history, direction, tabAlive)
    return next
      ? () => {
          setHistory(next)
          dispatch({ type: 'activate', key: next.keys[next.at] })
        }
      : null
  }
  // Raiz do git, senão a pasta: vai no campo do centro da barra de título.
  const [projectName, setProjectName] = useState<string | null>(null)
  useEffect(() => {
    if (!dir) return setProjectName(null)
    let alive = true
    ipc
      .projectNames([dir])
      .then(([n]) => alive && setProjectName(n ?? null))
      .catch(() => alive && setProjectName(null))
    return () => {
      alive = false
    }
  }, [dir])

  return { historyStep, projectName }
}
