import { toast } from '../../lib/toast'
import type { UsageSettings } from '../../shared/types'
import { nextAccount, shortName } from '../claude-account/account'
import { ClaudeAccountMenu } from '../claude-account/ClaudeAccountMenu'
import type { HandoffMode } from '../claude-account/handoff'
import type { TabAccounts } from '../claude-account/useTabAccounts'
import { InboxPanel } from '../notifications/InboxPanel'
import type { Inbox } from '../notifications/useInbox'
import { SessionsIndicator } from '../sessions/SessionsIndicator'
import { UpdateButton } from '../updater/UpdateButton'
import { UsageBattery } from '../usage-battery/UsageBattery'

interface Props {
  inbox: Inbox
  inboxOpen: boolean
  onInboxOpenChange: (open: boolean) => void
  tabExists: (key: number) => boolean
  /** Leva à aba (fechando as telas por cima). */
  onOpenTab: (key: number) => void
  onOpenSessions: () => void
  onToggleSessions: () => void
  accounts: TabAccounts
  activeKey: number | null
  activePtyId: () => number | null | undefined
  /** Continua o Claude da aba `key` na conta `dir`. */
  onContinue: (key: number, dir: string, mode: HandoffMode) => void
  usage: UsageSettings
  onOpenUsageSettings: () => void
}

/** Status da barra de título: avisos, sessões do Claude, conta, uso e atualização. */
export function TitleBarStatus(props: Props) {
  const { accounts, activeKey } = props

  // Perto do fim da sessão: oferece levar o Claude da aba ativa para a próxima conta.
  const onMark = (mark: number) => {
    const key = activeKey
    const dir = key == null ? undefined : accounts.dirs.get(key)
    const to = nextAccount(accounts.data, dir)
    if (mark < 95 || key == null || !to) return
    toast.warning(`Claude: ${mark}% da sessão usados`, {
      id: 'usage-handoff',
      duration: 30_000,
      description: `Dá para seguir esta sessão na conta ${shortName(to)}, numa aba nova.`,
      action: { label: `Continuar em ${shortName(to)}`, onAction: () => props.onContinue(key, to.dir, 'new') },
    })
  }

  return (
    <div className="flex flex-none items-center gap-1">
      <InboxPanel
        inbox={props.inbox}
        open={props.inboxOpen}
        onOpenChange={props.onInboxOpenChange}
        tabExists={props.tabExists}
        onOpenTab={props.onOpenTab}
        onOpenSessions={props.onOpenSessions}
      />
      <SessionsIndicator onOpen={props.onToggleSessions} />
      <ClaudeAccountMenu
        accounts={accounts}
        activeKey={activeKey}
        onContinue={(dir, mode) => {
          const key = activeKey
          if (key != null) props.onContinue(key, dir, mode)
        }}
      />
      <UsageBattery
        settings={props.usage}
        onMark={onMark}
        activePtyId={props.activePtyId}
        onOpenSettings={props.onOpenUsageSettings}
      />
      <UpdateButton />
    </div>
  )
}
