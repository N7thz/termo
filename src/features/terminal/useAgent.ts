import { type MutableRefObject, useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { SessionKind } from '../../shared/types'
import type { AgentState } from '../agent-status/agentState'

interface Options {
  kind: SessionKind
  visible: boolean
  onAgent: (state: AgentState) => void
  onClaudeSessionRef: MutableRefObject<((sessionId: string | null) => void) | undefined>
}

/** O Claude Code da aba (estado vindo dos hooks) e, com isso, se a aba se comporta como shell. */
export function useAgent({ kind, visible, onAgent, onClaudeSessionRef }: Options) {
  /** Id do pty, para a barra do Claude e para o id da conversa. */
  const [ptyId, setPtyId] = useState<number | null>(null)
  const [agentState, setAgentState] = useState<AgentState | null>(null)
  const agentStateRef = useRef<AgentState | null>(null)
  /**
   * O shell já mostrou um prompt. A aba do Claude roda `pwsh -NoExit -Command claude`: o primeiro prompt só
   * aparece quando o claude sai, e daí em diante ela é um shell comum (até a pessoa rodar `claude` de novo).
   */
  const [promptSeen, setPromptSeen] = useState(false)
  /** Shell no prompt: nenhum comando (nem o claude) está rodando. Lido no evento de estado do Claude. */
  const shellIdleRef = useRef(false)
  /** Claude rodando na aba: a aba do Claude Code ou um `claude` digitado no shell (os hooks avisam o estado). */
  const claudeRunning = (kind === 'claude' && !promptSeen) || (agentState != null && agentState !== 'off')
  /** Aba de shell, ou a do Claude depois que o claude saiu: ganha a barra do shell e a caixa de entrada. */
  const isShell = kind === 'shell' || (kind === 'claude' && promptSeen)
  /** O teclado e os anexos seguem ele. */
  const claudeRef = useRef(claudeRunning)
  claudeRef.current = claudeRunning

  const apply = (state: AgentState) => {
    agentStateRef.current = state
    setAgentState(state)
    onAgent(state)
  }

  // A cada mudança de estado do Claude, relê o id da conversa (muda no `/clear` e no `--resume`). Um pouco
  // depois, porque o hook do `SessionStart` que grava o id roda depois do que grava o estado.
  useEffect(() => {
    if (ptyId == null || agentState == null || agentState === 'off') {
      onClaudeSessionRef.current?.(null)
      return
    }
    let alive = true
    const timer = window.setTimeout(
      () =>
        void ipc.claudeSession(ptyId).then(
          (sid) => alive && onClaudeSessionRef.current?.(sid),
          () => {},
        ),
      300,
    )
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [ptyId, agentState, onClaudeSessionRef])

  // "Terminou" à vista vira "pronto" na cena da barra, como na lateral (o App faz o mesmo no mapa das abas).
  useEffect(() => {
    if (visible && agentState === 'done') {
      agentStateRef.current = 'idle'
      setAgentState('idle')
    }
  }, [visible, agentState])

  return {
    ptyId,
    setPtyId,
    agentState,
    agentStateRef,
    shellIdleRef,
    setPromptSeen,
    claudeRunning,
    claudeRef,
    isShell,
    apply,
  }
}
