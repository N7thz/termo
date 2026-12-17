import type { ITheme } from '@xterm/xterm'
import type { GitInfo, SessionKind, Settings, TabLaunch } from '../../shared/types'
import type { AgentState } from '../agent-status/agentState'
import type { TerminalActions } from '../context-menu/types'
import type { Severity, TriggerHit } from '../highlights/matchers'
import type { FinishedCommand } from '../notifications/notifications'
import type { ProblemGroup } from '../problems/store'
import type { ServerInfo } from '../server/server'
import type { Progress } from './programOsc'

export interface TerminalViewProps {
  kind: SessionKind
  /** Perfil de shell da aba (`pwsh`, `cmd`, `wsl:Ubuntu`...). Sem ele, vale `defaultShell`. Só vale na abertura. */
  shell?: string
  /** O backend abriu este shell: a aba guarda para a restauração reabrir igual. */
  onShell?: (shell: string) => void
  /** Aba com o foco (recebe o teclado). */
  active: boolean
  /** Aparece na tela; na tela dividida, a outra metade aparece sem ser a ativa. Padrão: `active`. */
  visible?: boolean
  /** O terminal recebeu o foco (clique na metade da tela dividida). */
  onFocus?: () => void
  settings: Settings
  /** Cores do terminal do tema ativo; trocam ao vivo. */
  terminalTheme: ITheme
  cwd?: string
  onTitle: (title: string) => void
  /** O backend pode trocar o tipo (ex.: Claude não instalado vira shell). */
  onKind: (kind: SessionKind) => void
  onClose: () => void
  /** Linha de erro/aviso nova na saída (para o contador da aba). */
  onSeverity?: (severity: Severity) => void
  /** Entrega as ações do xterm para o menu do botão direito; `null` quando o terminal some. */
  onActions?: (actions: TerminalActions | null) => void
  /** Pasta atual da aba (a cada mudança). */
  onCwd?: (cwd: string) => void
  /** Prompt novo: um comando terminou (bom momento para atualizar o git). */
  onPrompt?: () => void
  /** Estado do Claude Code da aba, vindo dos hooks (pensando, trabalhando, esperando...). */
  onAgent?: (state: AgentState) => void
  /** Id da conversa do Claude Code que roda na aba (para achar o plano no coord); `null` sem Claude. */
  onClaudeSession?: (sessionId: string | null) => void
  /** Um comando terminou (texto, código e duração), para o aviso de comando longo. */
  onCommandEnd?: (cmd: FinishedCommand) => void
  /** Id onde guardar o fim da saída (`undefined` = não guarda). Lido só ao abrir o terminal. */
  outputId?: string
  /** Escreve o texto guardado em `outputId` antes de abrir o shell (aba restaurada). */
  restoreOutput?: boolean
  /** Git da pasta da aba, para a linha de contexto (`null` fora de repositório). */
  git?: GitInfo | null
  /** Comando rodado no primeiro prompt da aba (ex.: `claude --resume <id>`, vindo da página de Sessões). */
  initialCommand?: string
  /** Aba do Claude aberta pela linha de comando (`termo.exe --claude ... -- <args>`): repassada ao claude. */
  launch?: TabLaunch
  /** O que a pessoa digitou nesta aba (para digitar em vários painéis). */
  onInput?: (data: string) => void
  /** Manda texto (os blocos selecionados) para uma aba do Claude Code, sem Enter. */
  onSendToClaude?: (text: string) => void
  /** Manda um pedido de correção (o erro de um comando) ao Claude Code da pasta, com Enter. */
  onFixWithClaude?: (text: string) => void
  /** Progresso mandado pelo programa (OSC 9;4); `null` quando acaba ou o processo sai. */
  onProgress?: (progress: Progress | null) => void
  /** Aviso mandado pelo programa (OSC 9 / OSC 777), já com a opção conferida e limitado no tempo. */
  onProgramNotice?: (title: string, body: string) => void
  /** Uma regra própria com avisar/marcar casou com uma linha nova da saída (gatilho). */
  onTrigger?: (hit: TriggerHit) => void
  /** Servidor rodando na aba (dev server): estado para o cartão da aba; `null` sem servidor. */
  onServer?: (info: ServerInfo | null) => void
  /** Problemas (erros/avisos de compiladores e linters) de um comando que terminou; `null` ao fechar a aba. */
  onProblems?: (group: ProblemGroup | null) => void
}

/** Os callbacks lidos de dentro do terminal, que mudam a cada render. */
export type TerminalCallbacks = Pick<
  TerminalViewProps,
  | 'onTitle'
  | 'onKind'
  | 'onShell'
  | 'onClose'
  | 'onSeverity'
  | 'onActions'
  | 'onCwd'
  | 'onPrompt'
  | 'onAgent'
  | 'onCommandEnd'
  | 'onInput'
  | 'onSendToClaude'
  | 'onFixWithClaude'
  | 'onProgress'
  | 'onProgramNotice'
  | 'onTrigger'
  | 'onServer'
  | 'onProblems'
>
