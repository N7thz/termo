import type { ITheme } from '@xterm/xterm'
import type { GitInfo } from '../../shared/types'
import type { AgentState } from '../agent-status/agentState'
import { openLink } from '../browser/links'
import { ClaudeBar } from '../claude-bar/ClaudeBar'
import type { NodeInfo } from '../node-version/types'
import { ServerBar } from '../server/ServerBar'
import type { ServerAction, ServerInfo } from '../server/server'
import { ContextBar } from './ContextBar'
import type { ShellFamily } from './notes'

interface Props {
  claudeRunning: boolean
  /** Shell fora do buffer alternativo: tem linha de contexto (ou a barra do servidor). */
  showShellBar: boolean
  ptyId: number | null
  agentState: AgentState | null
  /** Pasta com que a aba abriu (a barra do Claude) e a atual do shell (a linha de contexto). */
  cwd: string | null
  shellCwd: string | null
  git: GitInfo | null
  node: NodeInfo | null
  idle: boolean
  family: ShellFamily
  server: ServerInfo | null
  theme: ITheme
  fontFamily: string
  fontSize: number
  visible: boolean
  onSend: (data: string) => void
  onFocusTerminal: () => void
  onServerAction: (action: ServerAction) => void
  onRun: (command: string) => void
}

/** A linha de baixo do terminal: barra do Claude, do servidor ou de contexto. */
export function BottomBar(p: Props) {
  const font = { fontFamily: p.fontFamily, fontSize: p.fontSize }
  if (p.claudeRunning)
    return (
      <ClaudeBar
        ptyId={p.ptyId}
        agentState={p.agentState === 'off' ? null : p.agentState}
        cwd={p.cwd}
        git={p.git}
        theme={p.theme}
        {...font}
        visible={p.visible}
        onKeys={(data) => {
          p.onSend(data)
          p.onFocusTerminal()
        }}
        onCommand={(command) => {
          // O texto e o Enter separados: o Enter junto do texto o Claude Code trataria como colagem.
          p.onSend(command)
          window.setTimeout(() => p.onSend('\r'), 80)
          p.onFocusTerminal()
        }}
      />
    )
  if (!p.showShellBar) return null
  if (p.server)
    return (
      <ServerBar
        info={p.server}
        {...font}
        onOpen={(url, invert) => openLink(url, invert)}
        onRestart={() => p.onServerAction('restart')}
        onStop={() => p.onServerAction('stop')}
        onForceStop={() => p.onServerAction('force-stop')}
        onJump={(kind) => p.onServerAction(kind)}
      />
    )
  return (
    <ContextBar
      cwd={p.shellCwd}
      git={p.git}
      node={p.node}
      theme={p.theme}
      {...font}
      idle={p.idle}
      family={p.family}
      onRun={p.onRun}
    />
  )
}
