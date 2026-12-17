import type { ITheme } from '@xterm/xterm'
import type { Dispatch, MutableRefObject } from 'react'
import type { ClaudeLaunch, Profile, Settings } from '../../shared/types'
import { afterSeen } from '../agent-status/agentState'
import { TerminalMenu } from '../context-menu/TerminalMenu'
import type { TerminalActions, TerminalMenuAction } from '../context-menu/types'
import type { useInbox } from '../notifications/useInbox'
import type { useNotifier } from '../notifications/useNotifier'
import { reportProblems } from '../problems/store'
import { profileAgentLaunch } from '../profiles/profiles'
import { serverNotice } from '../server/server'
import type { useSendToClaude } from '../sessions/useSendToClaude'
import type { Tab, TabsAction } from '../tabs/tabs'
import type { usePanes } from '../tabs/usePanes'
import type { useTabStatus } from '../tabs/useTabStatus'
import type { useWorkspace } from '../workspace/useWorkspace'
import { TerminalView } from './TerminalView'

/** O que todos os painéis de terminal dividem. */
export interface PaneContext {
  active: number | null
  split: boolean
  dispatch: Dispatch<TabsAction>
  panes: ReturnType<typeof usePanes>
  status: ReturnType<typeof useTabStatus>
  workspace: ReturnType<typeof useWorkspace>
  notifier: ReturnType<typeof useNotifier>
  inbox: ReturnType<typeof useInbox>
  settings: Settings
  terminalTheme: ITheme
  shellName: string
  /** Pasta de abertura do app, para a aba sem pasta própria nem do perfil. */
  cwd: string | undefined
  profileOf: (tab: Tab) => Profile | undefined
  tabName: (tab: Tab) => string
  actionsRef: MutableRefObject<Map<number, TerminalActions>>
  initialCommands: MutableRefObject<Map<number, string>>
  launches: MutableRefObject<Map<number, ClaudeLaunch>>
  keepOutput: boolean
  outputIdOf: (tab: Tab) => string | undefined
  forwardInput: (key: number, data: string) => void
  sendToClaude: (text: string, submit: boolean, folder?: string | null) => void
  onClaudeState: ReturnType<typeof useSendToClaude>['onClaudeState']
  onMenuAction: (key: number, action: TerminalMenuAction) => void
}

/** O painel de uma aba: o terminal, o menu do botão direito e a ligação dos avisos dele com o app. */
export function TerminalPane({ tab, context: c }: { tab: Tab; context: PaneContext }) {
  const { dispatch, panes, status, workspace, notifier, inbox } = c
  const style = panes.styleOf(tab.key)
  const name = () => tab.label ?? tab.title
  /** A aba está à vista agora (lido na hora do aviso, não do render). */
  const seen = () => tab.key === status.activeRef.current || (style != null && !panes.hiddenByZoom(tab.key))
  return (
    // Painel próprio (não o TabsPanel): na tela dividida duas abas ficam visíveis ao mesmo tempo.
    // Sem cliques no painel em si: os painéis ficam empilhados e o de uma aba escondida, que vem
    // depois no DOM, tapava as barras da aba ativa. O terminal visível (pointer-events-auto) pega.
    <div
      role="tabpanel"
      aria-label={c.tabName(tab)}
      className={`pointer-events-none absolute ${style ? '' : 'inset-0'} ${c.split && style && tab.key !== c.active ? 'opacity-80' : ''} [transition:opacity_160ms_ease-out]`}
      style={style}
    >
      <TerminalMenu
        actions={() => c.actionsRef.current.get(tab.key)}
        onAction={(action) => c.onMenuAction(tab.key, action)}
      >
        <TerminalView
          kind={tab.kind}
          shell={tab.shell}
          onShell={(shell) => tab.shell !== shell && dispatch({ type: 'update', key: tab.key, patch: { shell } })}
          initialCommand={c.initialCommands.current.get(tab.key)}
          launch={c.launches.current.get(tab.key) ?? profileAgentLaunch(c.profileOf(tab)?.agent)}
          onInput={(data) => c.forwardInput(tab.key, data)}
          active={tab.key === c.active}
          visible={panes.isVisible(tab.key)}
          onFocus={() => tab.key !== c.active && dispatch({ type: 'activate', key: tab.key })}
          settings={c.settings}
          terminalTheme={c.terminalTheme}
          cwd={tab.cwd || c.profileOf(tab)?.cwd || c.cwd}
          onTitle={(title) =>
            // O ssh.exe põe o próprio caminho no título: a aba SSH mantém o nome do host.
            !(tab.shell?.startsWith('ssh:') && /ssh(\.exe)?$/i.test(title)) &&
            // Aba com nome dado na linha de comando (sessões do coord): o nome fica.
            !c.launches.current.get(tab.key)?.title &&
            dispatch({ type: 'update', key: tab.key, patch: { title } })
          }
          onKind={(kind) =>
            dispatch({
              type: 'update',
              key: tab.key,
              patch: { kind, title: kind === 'claude' ? 'Claude Code' : c.shellName },
            })
          }
          onClose={() => dispatch({ type: 'close', key: tab.key })}
          onSeverity={(severity) => status.onSeverity(tab.key, severity)}
          onAgent={(s) => {
            // Com a aba à vista, o "terminou" já entra como "pronto". Os avisos recebem o estado cru.
            status.setAgent(tab.key, seen() ? afterSeen(s) : s)
            c.onClaudeState(tab, s)
            notifier.agent(tab.key, tab.title, s)
            inbox.agent(tab.key, name(), workspace.info(tab.key).cwd ?? null, s)
          }}
          onServer={(info) => {
            const prev = status.setServer(tab.key, info)
            // Sino só quando a aba não está à vista: na frente, a barra do servidor já mostra.
            const notice = seen() ? null : serverNotice(prev, info)
            if (notice) inbox.program(tab.key, name(), notice.title, notice.body)
          }}
          onProblems={(group) => reportProblems(tab.key, `aba ${tab.key} · ${name()}`, group)}
          onClaudeSession={(sid) => status.setClaudeSession(tab.key, sid)}
          onSendToClaude={(text) => c.sendToClaude(text, false)}
          onFixWithClaude={(text) => c.sendToClaude(text, true, workspace.info(tab.key).cwd ?? null)}
          onProgress={(p) => status.setProgress(tab.key, p)}
          onTrigger={(hit) => {
            if (hit.notify) {
              notifier.program(name(), hit.line)
              inbox.trigger(tab.key, name(), hit.pattern, hit.line)
            }
            if (hit.mark && !seen()) status.onTriggerMark(tab.key, hit.line)
          }}
          onProgramNotice={(title, body) => {
            notifier.program(title || name(), body)
            inbox.program(tab.key, name(), title, body)
          }}
          onCommandEnd={(cmd) => {
            notifier.command(cmd)
            inbox.command(tab.key, name(), cmd)
            status.onCommandEnd(tab.key, seen(), cmd)
          }}
          outputId={c.outputIdOf(tab)}
          restoreOutput={c.keepOutput && tab.outputId != null}
          onActions={(actions) =>
            actions ? c.actionsRef.current.set(tab.key, actions) : c.actionsRef.current.delete(tab.key)
          }
          onCwd={(dir) => workspace.reportCwd(tab.key, dir)}
          onPrompt={() => workspace.reportPrompt(tab.key)}
          git={workspace.info(tab.key).git}
        />
      </TerminalMenu>
    </div>
  )
}
