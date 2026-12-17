import { useCallback, useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { type AgentState, withAgentState } from '../agent-status/agentState'
import type { Severity } from '../highlights/matchers'
import { type FinishedCommand, tabFinished } from '../notifications/notifications'
import type { TabAlertState } from '../notifications/TabAlert'
import type { ServerInfo } from '../server/server'
import { type Progress, taskbarProgress } from '../terminal/programOsc'
import { withAlert, withEntry, withProgress } from './tabMaps'
import type { TabsState } from './tabs'

/** O que cada aba está dizendo: alertas, progresso, estado e conversa do Claude, servidor. */
export function useTabStatus(state: Pick<TabsState, 'active' | 'tabs'>) {
  // Erros/avisos novos em abas em segundo plano; some ao abrir a aba.
  const [alerts, setAlerts] = useState<ReadonlyMap<number, TabAlertState>>(new Map())
  /** Progresso mandado pelo programa de cada aba (OSC 9;4). */
  const [progress, setProgress] = useState<ReadonlyMap<number, Progress>>(new Map())
  // Estado do Claude Code de cada aba (avatar). "Terminou" vira "pronto" quando a pessoa abre a aba.
  const [agents, setAgents] = useState<ReadonlyMap<number, AgentState>>(new Map())
  /** Conversa do Claude Code de cada aba (id do coord), para o card mostrar o plano da tarefa. */
  const [claudeSessions, setClaudeSessions] = useState<ReadonlyMap<number, string>>(new Map())
  /** Servidor rodando em cada aba (dev server), para a linha do cartão e os avisos de queda. */
  const [servers, setServers] = useState<ReadonlyMap<number, ServerInfo>>(new Map())
  const serversRef = useRef<ReadonlyMap<number, ServerInfo>>(servers)
  const activeRef = useRef(state.active)
  activeRef.current = state.active

  const onSeverity = useCallback((key: number, severity: Severity) => {
    if (activeRef.current === key) return
    setAlerts((prev) =>
      withAlert(prev, key, (a) => (severity === 'error' ? { errors: a.errors + 1 } : { warnings: a.warnings + 1 })),
    )
  }, [])
  /** Comando demorado terminou numa aba que não está à vista: marca a aba até ela ser aberta. */
  const onCommandEnd = (key: number, visible: boolean, cmd: FinishedCommand) => {
    const finished = tabFinished(cmd, visible)
    if (finished) setAlerts((prev) => withAlert(prev, key, () => ({ finished })))
  }
  /** Gatilho com "marcar" numa aba fora da vista. */
  const onTriggerMark = (key: number, line: string) =>
    setAlerts((prev) => withAlert(prev, key, () => ({ trigger: line })))
  const setAgent = (key: number, s: AgentState) => setAgents((m) => withAgentState(m, key, s))
  const setClaudeSession = (key: number, sid: string | null) => setClaudeSessions((m) => withEntry(m, key, sid || null))
  const setTabProgress = (key: number, p: Progress | null) => setProgress((m) => withProgress(m, key, p))
  /** Guarda o servidor da aba e devolve o anterior. */
  const setServer = (key: number, info: ServerInfo | null) => {
    const prev = serversRef.current.get(key) ?? null
    const next = new Map(serversRef.current)
    if (info) next.set(key, info)
    else next.delete(key)
    serversRef.current = next
    setServers(next)
    return prev
  }

  useEffect(() => {
    const key = state.active
    if (key == null) return
    setAgents((m) => (m.get(key) === 'done' ? withAgentState(m, key, 'idle') : m))
  }, [state.active])
  // Aba fechada: o estado dela sai do mapa.
  useEffect(() => {
    setAgents((m) => {
      const keys = new Set(state.tabs.map((t) => t.key))
      let next: ReadonlyMap<number, AgentState> = m
      for (const key of m.keys()) if (!keys.has(key)) next = withAgentState(next, key, 'off')
      return next
    })
  }, [state.tabs])
  useEffect(() => {
    const key = state.active
    if (key != null) setAlerts((prev) => withEntry(prev, key, null))
  }, [state.active])

  // Barra de tarefas: o progresso da aba ativa; sem ele, o de outra aba desta janela (um erro primeiro).
  const taskbar = taskbarProgress(progress, state.active)
  const taskbarKey = taskbar ? `${taskbar.state}:${taskbar.value}` : 'none'
  // biome-ignore lint/correctness/useExhaustiveDependencies: a chave resume o estado e o valor
  useEffect(() => {
    void ipc.windowProgress(taskbar?.state ?? 'none', taskbar?.value ?? 0).catch(() => undefined)
  }, [taskbarKey])

  return {
    activeRef,
    alerts,
    progress,
    agents,
    claudeSessions,
    servers,
    onSeverity,
    onCommandEnd,
    onTriggerMark,
    setAgent,
    setClaudeSession,
    setProgress: setTabProgress,
    setServer,
  }
}
