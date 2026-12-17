import { Button } from '@ui-sdk/react/button'
import { TabsList, TabsTab, TabsTabIcon } from '@ui-sdk/react/tabs'
import { Radio, X } from 'lucide-react'
import type { AgentState } from '../agent-status/agentState'
import { TabMenu } from '../context-menu/TabMenu'
import type { TabMenuAction } from '../context-menu/types'
import { TabAlert, type TabAlertState } from '../notifications/TabAlert'
import type { Progress } from '../terminal/programOsc'
import { tabLabel } from '../workspace/format'
import { TabKindIcon } from './TabKindIcon'
import type { Tab, TabGroup } from './tabs'

// Feedback no pointer-down (active:), sem esperar o click. Ao fechar, a aba encolhe até sumir.
const TAB =
  'group/tab flex h-7 min-w-27.5 max-w-50 animate-tab-in cursor-default items-center gap-1.5 rounded-lg pr-1.5 pl-2.5 text-[12.5px] tracking-[0.005em] text-muted [transition:background-color_160ms_ease-out,color_160ms_ease-out,box-shadow_200ms_ease-out,scale_400ms_var(--spring)] hover:bg-surface-hover hover:text-text active:scale-[0.97] active:duration-60 has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-accent data-active:bg-surface data-active:font-[560] data-active:text-text data-active:shadow-tab data-closing:pointer-events-none data-closing:-mx-px data-closing:max-w-0 data-closing:min-w-0 data-closing:overflow-hidden data-closing:px-0 data-closing:opacity-0 data-closing:[transition:max-width_180ms_var(--spring-soft),padding_180ms_var(--spring-soft),opacity_120ms_ease-out] motion-reduce:animate-none motion-reduce:[transition:background-color_120ms,color_120ms,opacity_120ms] motion-reduce:active:scale-100'

const TAB_CLOSE =
  'grid size-5 place-items-center rounded-[5px] text-[15px] leading-none opacity-0 [transition:opacity_120ms_ease-out,background-color_120ms_ease-out,scale_300ms_var(--spring)] group-hover/tab:opacity-70 group-data-active/tab:opacity-70 hover:bg-border hover:opacity-100 active:scale-[0.88] active:duration-50 motion-reduce:active:scale-100'

interface Props {
  /** Escondida (com a lateral as abas ficam nela), mas continua montada: o Tabs da janela usa a lista. */
  hidden: boolean
  tabs: readonly Tab[]
  active: number | null
  groups: readonly TabGroup[]
  closing: ReadonlySet<number>
  shellName: string
  agents: ReadonlyMap<number, AgentState>
  broadcasting: ReadonlySet<number>
  alerts: ReadonlyMap<number, TabAlertState>
  progress: ReadonlyMap<number, Progress>
  /** Tons do terminal para o anel de progresso (erro e pausa). */
  colors: { red?: string; yellow?: string }
  partnerOf: (key: number) => number | undefined
  isClaudeTab: (tab: Tab) => boolean
  onAction: (tab: Tab, action: TabMenuAction) => void
  onClose: (key: number) => void
}

/** Abas na barra de título, quando a lateral está escondida. */
export function TopTabStrip(props: Props) {
  const { tabs, active, partnerOf } = props
  return (
    <TabsList
      className={`flex min-w-0 gap-0.5 overflow-x-auto py-0.5 [scrollbar-width:none] ${props.hidden ? 'hidden' : ''}`}
      aria-label="Abas"
    >
      {tabs.map((tab, index) => {
        const label = tabLabel(tab, props.shellName, props.isClaudeTab(tab))
        return (
          <TabMenu
            key={tab.key}
            first={index === 0}
            last={index === tabs.length - 1}
            alone={tabs.length === 1}
            groups={props.groups.filter((g) => g.id !== tab.group)}
            inGroup={!!tab.group}
            split={partnerOf(tab.key) != null}
            canSplitWithActive={active != null && tab.key !== active && partnerOf(tab.key) !== active}
            onAction={(action) => props.onAction(tab, action)}
            trigger={
              <div
                data-active={tab.key === active || undefined}
                data-closing={props.closing.has(tab.key) || undefined}
                className={TAB}
                onAuxClick={(e) => e.button === 1 && props.onClose(tab.key)}
                title={label}
              />
            }
          >
            <TabsTab
              className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-start outline-none"
              value={String(tab.key)}
            >
              <TabsTabIcon className="flex">
                <TabKindIcon kind={tab.kind} shell={tab.shell} agent={props.agents.get(tab.key)} />
              </TabsTabIcon>
              <span className="flex-1 truncate">{label}</span>
              {props.broadcasting.has(tab.key) && (
                <Radio size={12} className="flex-none text-accent" aria-label="Recebendo o que é digitado" role="img" />
              )}
              <TabAlert
                alert={props.alerts.get(tab.key)}
                progress={props.progress.get(tab.key)}
                colors={props.colors}
              />
            </TabsTab>
            {/* Fora do tab (botão dentro de botão é inválido) e fora da ordem de Tab: pelo teclado é Ctrl+Shift+W. */}
            <Button
              className={TAB_CLOSE}
              tabIndex={-1}
              aria-label={`Fechar ${label}`}
              onClick={() => props.onClose(tab.key)}
            >
              <X size={12} />
            </Button>
          </TabMenu>
        )
      })}
    </TabsList>
  )
}
