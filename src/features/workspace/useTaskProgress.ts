import { useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { PlanProgress, StateResponse } from '../sessions/sessions'

/** O `/state` do coord só lê um arquivo: dá para reler a cada poucos segundos enquanto há abas do Claude. */
const POLL_MS = 5000

/**
 * Progresso do plano de cada aba, tirado do `/state` do coord. `sessions` diz a conversa do Claude de cada
 * aba; sessão sem plano (ou plano sem etapas) fica de fora.
 */
export function tasksFrom(
  state: Pick<StateResponse, 'sessions'> | null | undefined,
  sessions: ReadonlyMap<number, string>,
): Map<number, PlanProgress> {
  const out = new Map<number, PlanProgress>()
  for (const [key, sid] of sessions) {
    const s = state?.sessions?.[sid]
    const p = s?.progress
    if (!p || !(p.total > 0)) continue
    out.set(key, { ...p, titulo: p.titulo ?? s.plan?.titulo })
  }
  return out
}

const same = (a: ReadonlyMap<number, PlanProgress>, b: ReadonlyMap<number, PlanProgress>) =>
  a.size === b.size &&
  [...a].every(([k, p]) => {
    const q = b.get(k)
    return !!q && q.done === p.done && q.total === p.total && q.atual === p.atual && q.titulo === p.titulo
  })

/** Lê o progresso das abas do Claude no coord, só com a janela visível e enquanto houver alguma. */
export function useTaskProgress(sessions: ReadonlyMap<number, string>): ReadonlyMap<number, PlanProgress> {
  const [tasks, setTasks] = useState<ReadonlyMap<number, PlanProgress>>(new Map())
  const sessionsRef = useRef(sessions)
  sessionsRef.current = sessions
  const ids = [...sessions.values()].sort().join(',')

  useEffect(() => {
    if (!ids) {
      setTasks((cur) => (cur.size ? new Map() : cur))
      return
    }
    let alive = true
    const poll = () => {
      if (document.hidden) return
      ipc
        .coordState()
        .then((raw) => {
          if (!alive) return
          const next = tasksFrom(raw as StateResponse, sessionsRef.current)
          setTasks((cur) => (same(cur, next) ? cur : next))
        })
        // Painel do coord fora do ar: some a linha do plano, o resto do card continua.
        .catch(() => alive && setTasks((cur) => (cur.size ? new Map() : cur)))
    }
    poll()
    const timer = window.setInterval(poll, POLL_MS)
    document.addEventListener('visibilitychange', poll)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [ids])

  return tasks
}
