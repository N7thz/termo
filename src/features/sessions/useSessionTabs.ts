import type { MutableRefObject } from 'react'
import type { ClaudeLaunch } from '../../shared/types'
import type { AgentState } from '../agent-status/agentState'
import type { TerminalActions } from '../context-menu/types'
import { connectPortTabs } from '../ports/tabs'
import { portLabel, type ServerAction, type ServerInfo, statusLabel, type TabServer } from '../server/server'
import type { Tab } from '../tabs/tabs'
import { tabLabel } from '../workspace/format'
import type { TabSummary } from './board'
import { isManagerLaunch } from './manager'
import { useBoard } from './useBoard'

interface Options {
  tabs: Tab[]
  shellName: string
  cwdOf: (key: number) => string | null | undefined
  agents: ReadonlyMap<number, AgentState>
  claudeSessions: ReadonlyMap<number, string>
  servers: ReadonlyMap<number, ServerInfo>
  actionsRef: MutableRefObject<Map<number, TerminalActions>>
  launches: MutableRefObject<Map<number, ClaudeLaunch>>
  focusTab: (key: number) => void
  showSessions: boolean
}

/** As abas vistas de fora (painel de Sessões, portas, servidores) e os dados do painel. */
export function useSessionTabs(o: Options) {
  const ptyOf = (key: number) => o.actionsRef.current.get(key)?.ptyId?.()
  // Sem useMemo: a pasta vem do workspace (muda no `cd` sem mudar a lista de abas) e a conta é barata.
  const sessionTabs: TabSummary[] = o.tabs.map((t) => {
    const server = o.servers.get(t.key)
    return {
      key: t.key,
      num: t.key,
      // O mesmo nome da lateral (sem o caminho do .exe nem o ícone animado do Claude).
      title: tabLabel(t, o.shellName, (o.agents.get(t.key) ?? 'off') !== 'off'),
      kind: t.kind === 'claude' ? 'claude' : 'shell',
      cwd: o.cwdOf(t.key) ?? t.cwd ?? null,
      agent: o.agents.get(t.key) ?? null,
      sessionId: o.claudeSessions.get(t.key) ?? null,
      parent: t.parent ?? null,
      ptyId: ptyOf(t.key) ?? null,
      manager: isManagerLaunch(o.launches.current.get(t.key)),
      server: server
        ? `${statusLabel(server, Date.now())}${server.urls[0] ? ` · ${portLabel(server.urls[0])}` : ''}`
        : null,
    }
  })
  // Servidores de todas as abas, na ordem das abas, para o painel da barra inferior.
  const tabServers: TabServer[] = sessionTabs.flatMap((t) => {
    const info = o.servers.get(t.key)
    return info ? [{ key: t.key, tab: `aba ${t.num} · ${t.title}`, info }] : []
  })
  /** Reiniciar/parar pelo terminal da aba; "ver o erro" também leva à aba (a rolagem espera ela aparecer). */
  const serverAction = (key: number, action: ServerAction) => {
    if (action === 'error' || action === 'warning') {
      o.focusTab(key)
      window.setTimeout(() => o.actionsRef.current.get(key)?.server?.(action), 60)
    } else o.actionsRef.current.get(key)?.server?.(action)
  }
  // Painel de portas e "porta ocupada": de que aba é o processo.
  connectPortTabs((ptyId) => {
    const t = sessionTabs.find((x) => ptyOf(x.key) === ptyId)
    return t ? { key: t.key, label: `aba ${t.num} · ${t.title}` } : null
  }, o.focusTab)
  // Conversas, git e coord das abas: o painel de Sessões, os selos da lateral e o contador da barra inferior.
  const board = useBoard(sessionTabs, o.showSessions)

  return { sessionTabs, tabServers, serverAction, board }
}
