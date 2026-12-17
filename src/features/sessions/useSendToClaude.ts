import { type Dispatch, type MutableRefObject, useRef } from 'react'
import type { SessionKind } from '../../shared/types'
import type { AgentState } from '../agent-status/agentState'
import type { TerminalActions } from '../context-menu/types'
import type { Tab, TabsAction } from '../tabs/tabs'
import type { OpenTab } from '../tabs/useOpenTab'

interface Options {
  tabs: Tab[]
  active: number | null
  dispatch: Dispatch<TabsAction>
  openTab: OpenTab
  agents: ReadonlyMap<number, AgentState>
  cwdOf: (key: number) => string | null | undefined
  /** Pasta onde abrir a aba do Claude nova quando o texto não pede uma. */
  defaultCwd: string | null
  actionsRef: MutableRefObject<Map<number, TerminalActions>>
}

/** Manda texto (revisão de código, erros, blocos, recados) para uma aba do Claude Code. */
export function useSendToClaude(o: Options) {
  /** Texto esperando uma aba do Claude ficar pronta (`key` nula: a próxima aba do Claude que abrir). */
  const pending = useRef<{ text: string; key: number | null; at: number; submit: boolean } | null>(null)

  const deliver = (key: number, text: string, submit = true) => {
    o.dispatch({ type: 'activate', key })
    // Um instante para a aba aparecer e o xterm receber o foco antes da colagem.
    window.setTimeout(() => {
      const actions = o.actionsRef.current.get(key)
      if (submit) actions?.sendText?.(text)
      else actions?.pasteText?.(text)
    }, 150)
  }
  /**
   * `submit: false` só cola (blocos mandados como contexto: a pessoa escreve a pergunta e manda). Com `folder`
   * (o erro de um comando), só serve uma aba do Claude nessa pasta: sem ela, abre uma nova ali.
   */
  const send = (text: string, submit = true, folder?: string | null) => {
    const norm = (dir: string) => dir.replace(/[\\/]+$/, '').toLowerCase()
    const inFolder = (t: Tab) => {
      const dir = o.cwdOf(t.key)
      return !folder || (dir != null && norm(dir) === norm(folder))
    }
    const active = o.tabs.find((t) => t.key === o.active)
    const target =
      active?.kind === 'claude' && inFolder(active) ? active : o.tabs.find((t) => t.kind === 'claude' && inFolder(t))
    const ready = target && o.agents.get(target.key) && o.agents.get(target.key) !== 'off'
    if (target && ready) return deliver(target.key, text, submit)
    pending.current = { text, key: target?.key ?? null, at: Date.now(), submit }
    if (target) o.dispatch({ type: 'activate', key: target.key })
    else o.openTab('claude', { cwd: folder ?? o.defaultCwd ?? undefined })
  }
  /** O texto que a aba `key`, ainda por abrir, vai receber quando o Claude ficar pronto. */
  const queue = (key: number, text: string) => {
    pending.current = { text, key, at: Date.now(), submit: true }
  }
  /** O Claude da aba ficou pronto: entrega o texto pendente (vale por 2 minutos). */
  const onClaudeState = (tab: { key: number; kind: SessionKind }, s: AgentState) => {
    const p = pending.current
    if (!p || s !== 'idle' || tab.kind !== 'claude') return
    if (p.key != null && p.key !== tab.key) return
    pending.current = null
    if (Date.now() - p.at < 120_000) deliver(tab.key, p.text, p.submit)
  }

  return { deliver, send, queue, onClaudeState }
}
