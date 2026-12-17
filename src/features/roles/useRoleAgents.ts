import { useEffect, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { AgentDef } from './RolesContext'

/** Agentes de `.claude/agents` do projeto em `cwd` e de `~/.claude/agents`, para o menu "nova aba". */
export function useRoleAgents(cwd: string | null): AgentDef[] {
  const [agents, setAgents] = useState<AgentDef[]>([])
  useEffect(() => {
    let alive = true
    ipc
      .claudeAgents(cwd)
      .then((a) => alive && setAgents(a))
      .catch(() => alive && setAgents([]))
    return () => {
      alive = false
    }
  }, [cwd])
  return agents
}
