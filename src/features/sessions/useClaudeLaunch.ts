import { listen } from '@tauri-apps/api/event'
import { type MutableRefObject, useEffect, useRef } from 'react'
import type { ClaudeLaunch } from '../../shared/types'
import { placeFor } from '../cli/useCliActions'
import type { TerminalActions } from '../context-menu/types'
import type { TabsState } from '../tabs/tabs'
import type { OpenTab } from '../tabs/useOpenTab'
import { MANAGER_TITLE, openManagerKey, recadoPrompt, SESSIONS_AGENT } from './manager'

interface Options {
  state: TabsState
  stateRef: MutableRefObject<TabsState>
  actionsRef: MutableRefObject<Map<number, TerminalActions>>
  openTab: OpenTab
  cwdOf: (key: number) => string | null | undefined
  setShowSessions: (show: boolean) => void
  focusTab: (key: number) => void
  deliver: (key: number, text: string) => void
  ready: boolean
  isMain: boolean
  pendingLaunch: MutableRefObject<ClaudeLaunch | null>
}

/** Abas do Claude pedidas pela linha de comando (termo.exe --claude ...; o coord abre as sessões assim) e o Gerente. */
export function useClaudeLaunch(o: Options) {
  /** Pedido de cada aba aberta assim (pela chave da aba). Não entra na sessão salva. */
  const launches = useRef(new Map<number, ClaudeLaunch>())

  const open = (l: ClaudeLaunch) => {
    launches.current.set(o.state.nextKey, l)
    o.setShowSessions(false)
    // Pedida de dentro de uma aba (`--parent-pty`, o coord e o `termo --claude`): entra logo abaixo dela, como filha.
    const place = placeFor(
      { state: () => o.stateRef.current, actions: (key) => o.actionsRef.current.get(key) },
      l.parentPty ?? null,
      null,
    )
    o.openTab('claude', { cwd: l.cwd ?? undefined, title: l.title ?? undefined, ...place })
  }
  const launchManager = (prompt: string) =>
    open({
      args: ['--agent', SESSIONS_AGENT, prompt],
      cwd: o.state.active != null ? (o.cwdOf(o.state.active) ?? null) : null,
      title: MANAGER_TITLE,
      promptFile: null,
      closeOnExit: false,
    })
  /**
   * Botão "Gerente" da página de Sessões: aba do Claude com o agente `sessoes` (~/.claude/agents/sessoes.md),
   * que já começa pelo recap. Se ela já estiver aberta, só vai para ela.
   */
  const openManager = () => {
    const existing = openManagerKey(launches.current, o.state.tabs)
    if (existing != null) return o.focusTab(existing)
    launchManager('Faça o recap das sessões abertas e aponte os conflitos entre elas.')
  }
  /**
   * "Mandar recado" do painel de Sessões: o Gerente manda pelo canal entre sessões do Claude Code (o Termo não
   * fala esse protocolo). Com o Gerente fechado, ele abre já com o recado como primeiro pedido.
   */
  const sendRecado = (name: string, text: string) => {
    const ask = recadoPrompt(name, text)
    const existing = openManagerKey(launches.current, o.state.tabs)
    if (existing != null) return o.deliver(existing, ask)
    launchManager(ask)
  }

  const openRef = useRef(open)
  openRef.current = open
  useEffect(() => {
    if (!o.ready || !o.pendingLaunch.current) return
    const l = o.pendingLaunch.current
    o.pendingLaunch.current = null
    openRef.current(l)
  }, [o.ready, o.pendingLaunch])
  useEffect(() => {
    if (!o.isMain) return
    const off = listen<ClaudeLaunch>('termo-launch', (e) => openRef.current(e.payload))
    return () => void off.then((f) => f())
  }, [o.isMain])

  return { launches, open, openManager, sendRecado }
}
