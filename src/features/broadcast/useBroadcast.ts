import { type MutableRefObject, useMemo, useState } from 'react'
import type { TerminalActions } from '../context-menu/types'
import type { Tab, TabsState } from '../tabs/tabs'
import { broadcastTargets, isTyped } from './broadcast'

/**
 * Digitar em vários painéis: o que é digitado na aba ativa vai também para as outras abas do grupo dela
 * (ou para o par da tela dividida). Fica ligado até desligar; não é salvo.
 */
export function useBroadcast(
  state: TabsState,
  isClaudeTab: (tab: Tab) => boolean,
  actionsRef: MutableRefObject<Map<number, TerminalActions>>,
) {
  const [on, setOn] = useState(false)
  const targets = on ? broadcastTargets(state, state.active, isClaudeTab) : []
  const receiving = new Set(targets)
  // Quem transmite (a aba ativa) e quem recebe ganham a indicação; sem destino, ninguém.
  const broadcasting = useMemo(
    () => new Set(targets.length > 0 && state.active != null ? [state.active, ...targets] : []),
    [targets, state.active],
  )
  const forward = (key: number, data: string) => {
    if (!on || key !== state.active || !isTyped(data)) return
    for (const target of targets) actionsRef.current.get(target)?.write?.(data)
  }
  return {
    on,
    targets,
    receiving,
    broadcasting,
    forward,
    toggle: () => setOn((v) => !v),
    stop: () => setOn(false),
  }
}
