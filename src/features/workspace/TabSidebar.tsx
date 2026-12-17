import { Button } from '@ui-sdk/react/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  Folder,
  FolderTree,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Radio,
  Shuffle,
  StickyNote,
  TriangleAlert,
  X,
} from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import { Scroller } from '../../lib/Scroller'
import { tooltip } from '../../lib/ui'
import { MAX_PROFILES } from '../../shared/settings'
import type { Profile, SessionKind } from '../../shared/types'
import { AGENT_LABEL, type AgentState, needsAttention } from '../agent-status/agentState'
import { openLink } from '../browser/links'
import type { TabAccount } from '../claude-account/useTabAccounts'
import { TabMenu } from '../context-menu/TabMenu'
import type { TabMenuAction } from '../context-menu/types'
import { ProfileEditor } from '../profiles/ProfileEditor'
import { isPinned, profileColorCss } from '../profiles/profiles'
import { ServerCardLine } from '../server/ServerCardLine'
import type { ServerInfo } from '../server/server'
import type { TabMarks } from '../sessions/board'
import { type PlanProgress, progressLabel } from '../sessions/sessions'
import { NewShellMenu } from '../shell-profiles/NewShellMenu'
import { TabKindIcon } from '../tabs/TabKindIcon'
import { lastLine, MAX_GROUP_NAME, MAX_TAB_LABEL, type Tab, type TabGroup } from '../tabs/tabs'
import { folderName, tabLabel } from './format'
import { GitBranch } from './GitDiff'
import { type TreeRow, treeRows } from './indent'
import { type DropTarget, useFlip, useTabDrag } from './useTabDrag'
import type { TabInfo } from './useWorkspace'

interface Props {
  profiles: readonly Profile[]
  profile: Profile
  /** Abas do perfil atual. */
  tabs: readonly Tab[]
  active: number | null
  info: (key: number) => TabInfo
  onActivate: (key: number) => void
  onClose: (key: number) => void
  /** Aba nova no perfil atual; com `cwd`, abre naquela pasta; com `shellId`, naquele shell. */
  onNew: (kind: SessionKind, cwd?: string, shellId?: string) => void
  /** `defaultShell` das configurações: item marcado no menu de modos. */
  defaultShell: string
  /** Nome do shell padrão: título das abas cujo shell só manda o caminho do executável. */
  shellName: string
  onTabAction: (tab: Tab, action: TabMenuAction) => void
  /** Nome dado à aba; `null` volta ao título automático. */
  onRename: (key: number, label: string | null) => void
  onSwitchProfile: (id: string) => void
  onAddProfile: () => void
  onEditProfile: (patch: Partial<Profile>) => void
  onDeleteProfile: () => void
  onUnpin: (dir: string) => void
  /** Abas fechando: encolhem antes de sair (a mesma saída da barra de abas). */
  closing: ReadonlySet<number>
  /** Alertas de erro/aviso por aba (o mesmo contador da barra de abas). */
  renderAlert?: (key: number) => ReactNode
  /** Grupos do perfil atual. */
  groups: readonly TabGroup[]
  onGroupToggle: (id: string) => void
  onGroupRename: (id: string, name: string) => void
  /** Desfaz o grupo (as abas ficam soltas). */
  onGroupDelete: (id: string) => void
  /** Aba → a outra metade da tela dividida, para o indicador e o menu. */
  partnerOf: (key: number) => number | undefined
  /** Estado do Claude Code de cada aba (avatar no lugar do ícone). */
  agents?: ReadonlyMap<number, AgentState>
  /** Conta do Claude de cada aba (só com 2+ contas): borda suave na cor da conta. */
  accounts?: ReadonlyMap<number, TabAccount>
  /** Abas do Gerente (agente `sessoes`): cartão no tom do Claude, para achá-las de relance. */
  managers?: ReadonlySet<number>
  /** Plano da tarefa no coord de cada aba do Claude (etapas feitas e a atual). */
  tasks?: ReadonlyMap<number, PlanProgress>
  /** Servidor rodando em cada aba (dev server): uma linha de estado no cartão. */
  servers?: ReadonlyMap<number, ServerInfo>
  /** Leva à aba e à linha do primeiro erro do servidor dela. */
  onServerError?: (key: number) => void
  /** Selos do painel de Sessões nas abas com Claude: arquivos sem commit, conflito com outra aba, pronta sem ver. */
  marks?: ReadonlyMap<number, TabMarks>
  /** Arrastar: põe a aba antes de `before` (ou no fim do grupo `group`; `null` = soltas). */
  onReorder: (key: number, before: number | null, group: string | null) => void
  /** Abas que estão digitando junto (digitar em vários painéis): ganham um ícone de transmissão. */
  broadcasting?: ReadonlySet<number>
  /** Aba solta sobre o terminal: abre ao lado da aba ativa. */
  onSplitWith: (key: number) => void
  /** Lateral minimizada: faixa estreita só com os ícones. */
  collapsed: boolean
  onToggleCollapsed: () => void
  /** Junta as abas soltas do perfil em grupos pelo projeto (repositório) de cada uma. */
  onGroupByProject: () => void
}

/** Largura da lateral aberta e minimizada (o App usa a mesma para animar a coluna). */
// Aberta, ocupa o wrapper do App, que guarda a largura arrastada (padrão 224px).
export const SIDEBAR_WIDTH = { open: 'w-full', collapsed: 'w-14' } as const

/** Botão quadrado da faixa minimizada (favoritos, pastas fixadas, nova aba). */
const RAIL_BUTTON =
  'grid size-10 flex-none place-items-center rounded-[10px] text-muted outline-none [transition:background-color_140ms_ease-out,color_140ms_ease-out,scale_300ms_var(--spring)] hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent active:scale-[0.94] motion-reduce:active:scale-100'

/** Botão de minimizar/expandir a lateral, com o atalho no tooltip. */
function CollapseButton({ collapsed, onClick }: { collapsed: boolean; onClick: () => void }) {
  const label = collapsed ? 'Expandir a lateral' : 'Minimizar a lateral'
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className="grid size-7 flex-none place-items-center rounded-[7px] text-muted outline-none hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
            aria-label={label}
            aria-expanded={!collapsed}
            onClick={onClick}
          />
        }
      >
        {collapsed ? <PanelLeftOpen aria-hidden size={15} /> : <PanelLeftClose aria-hidden size={15} />}
      </TooltipTrigger>
      <TooltipContent className={tooltip} side="right" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

/** Ícone com tooltip à direita, para a faixa minimizada. */
function RailButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<button type="button" className={RAIL_BUTTON} aria-label={label} onClick={onClick} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent className={tooltip} side="right" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

/** Cabeçalho do grupo: recolhe/abre no clique, renomeia no duplo clique, desfaz no X. */
/** Campo do nome da aba. `onDone(undefined)` = cancelou; vazio volta ao título automático. */
function TabNameInput({
  value,
  placeholder,
  onDone,
}: {
  value: string
  placeholder: string
  onDone: (name: string | null | undefined) => void
}) {
  const done = useRef(false)
  const finish = (name: string | null | undefined) => {
    if (done.current) return
    done.current = true
    onDone(name)
  }
  return (
    <input
      // biome-ignore lint/a11y/noAutofocus: o campo só aparece depois do pedido de renomear.
      autoFocus
      aria-label="Nome da aba"
      maxLength={MAX_TAB_LABEL}
      defaultValue={value}
      placeholder={placeholder}
      onFocus={(e) => e.currentTarget.select()}
      className="pointer-events-auto relative z-1 h-6 min-w-0 flex-1 rounded-[6px] border border-accent bg-field px-1.5 text-[13px] font-medium text-text outline-none placeholder:text-muted"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => finish(e.currentTarget.value.trim() || null)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(e.currentTarget.value.trim() || null)
        if (e.key === 'Escape') finish(undefined)
      }}
    />
  )
}

function GroupHeader({
  group,
  count,
  onToggle,
  onRename,
  onDelete,
  busy = 0,
  waiting = 0,
}: {
  group: TabGroup
  count: number
  /** Claudes do grupo trabalhando e esperando você (no lugar do contador, como o indicador de Sessões). */
  busy?: number
  waiting?: number
  onToggle: () => void
  onRename: (name: string) => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  if (editing) {
    return (
      <input
        // biome-ignore lint/a11y/noAutofocus: o campo só aparece depois do duplo clique em "renomear".
        autoFocus
        aria-label="Nome do grupo"
        maxLength={MAX_GROUP_NAME}
        defaultValue={group.name}
        className="mx-0.5 h-8 rounded-[8px] border border-accent bg-field px-2 text-[12px] font-semibold text-text outline-none"
        onBlur={(e) => {
          onRename(e.currentTarget.value)
          setEditing(false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setEditing(false)
        }}
      />
    )
  }
  return (
    <div className={`${ROW} h-8 gap-1.5 font-semibold`}>
      <button
        type="button"
        className="absolute inset-0 rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-accent"
        aria-expanded={!group.collapsed}
        aria-label={`Grupo ${group.name}, ${count} aba(s)${busy ? `, ${busy} Claude trabalhando` : ''}${waiting ? `, ${waiting} esperando você` : ''}`}
        title="Clique para recolher · duplo clique para renomear"
        onClick={onToggle}
        onDoubleClick={() => setEditing(true)}
      />
      <ChevronRight
        aria-hidden
        size={13}
        className={`pointer-events-none flex-none [transition:rotate_260ms_var(--spring)] motion-reduce:transition-none ${group.collapsed ? '' : 'rotate-90'}`}
      />
      <span className="pointer-events-none min-w-0 flex-1 truncate text-[12px] tracking-[0.01em]">{group.name}</span>
      <span className="pointer-events-none flex items-center gap-1.5 pr-6 text-[11px] font-normal tabular-nums">
        {busy > 0 && (
          <span className="text-accent" title={`${busy} Claude trabalhando`}>
            {busy}
          </span>
        )}
        {waiting > 0 && (
          <span style={{ color: 'var(--tone-yellow, var(--accent))' }} title={`${waiting} esperando você`}>
            {waiting}
          </span>
        )}
        <span className="opacity-70">{count}</span>
      </span>
      <Button className={ROW_CLOSE} tabIndex={-1} aria-label={`Desfazer o grupo ${group.name}`} onClick={onDelete}>
        <X size={12} />
      </Button>
    </div>
  )
}

const ROW =
  'group/row relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[12.5px] text-muted [transition:background-color_140ms_ease-out,color_140ms_ease-out,scale_300ms_var(--spring)] hover:bg-surface-hover hover:text-text active:scale-[0.98] active:duration-60 motion-reduce:active:scale-100'

const CLOSE =
  'absolute grid size-6 place-items-center rounded-md opacity-0 group-hover/row:opacity-70 group-data-active/row:opacity-70 hover:bg-border hover:opacity-100'

/** Fechar das linhas de uma linha só (pastas fixadas): centrado na altura. */
const ROW_CLOSE = `${CLOSE} top-1/2 right-2 -translate-y-1/2`

/** Fechar dos cartões de aba: alinhado com a linha do título. */
const CARD_CLOSE = `${CLOSE} top-2 right-2`

const SECTION = 'px-2 pt-3 pb-1 text-[10.5px] font-semibold tracking-[0.06em] text-muted uppercase'

/**
 * Lateral no estilo do Dia: perfil no topo, pastas fixadas, as abas do perfil, "Nova aba" (o jeito
 * de abrir aba, com o menu de modos) e, embaixo, os pontos para trocar de perfil.
 */
export function TabSidebar(props: Props) {
  const { profiles, profile, tabs, active, info, onActivate, onClose, onNew, onTabAction, renderAlert } = props
  const { closing } = props
  // Aba com o nome em edição (duplo clique no nome ou "Renomear aba…" no menu).
  const [renaming, setRenaming] = useState<number | null>(null)
  // Abas com as filhas recolhidas (só na lateral; não entra na sessão salva).
  const [shut, setShut] = useState<ReadonlySet<number>>(() => new Set())
  const toggleShut = (key: number) =>
    setShut((cur) => {
      const next = new Set(cur)
      if (!next.delete(key)) next.add(key)
      return next
    })
  const runTabAction = (tab: Tab, action: TabMenuAction) => {
    if (action !== 'rename') return onTabAction(tab, action)
    if (props.collapsed) props.onToggleCollapsed()
    setRenaming(tab.key)
  }

  // Sentido da troca de perfil: o conteúdo entra pela direita indo para um ponto à direita, e vice-versa,
  // como o carrossel de perfis do Dia (sai e volta pelo mesmo caminho).
  const index = profiles.findIndex((p) => p.id === profile.id)
  const last = useRef({ id: profile.id, index, slide: '' })
  if (last.current.id !== profile.id) {
    const next = index >= last.current.index ? 'animate-slide-next' : 'animate-slide-prev'
    last.current = { id: profile.id, index, slide: next }
  }
  const slide = last.current.slide

  // Ordem da tela (grupos e depois as soltas), para traduzir "embaixo de X" em "antes da próxima".
  const knownGroups = new Set(props.groups.map((g) => g.id))
  const groupOf = (t: Tab) => (t.group && knownGroups.has(t.group) ? t.group : null)
  const order = [
    ...props.groups.flatMap((g) => tabs.filter((t) => t.group === g.id)),
    ...tabs.filter((t) => !groupOf(t)),
  ]
  const { dragKey, handlers } = useTabDrag({ onMove: moveTo, onSplit: props.onSplitWith })
  const navRef = useRef<HTMLElement>(null)
  // Muda a ordem (ou o grupo de uma aba): as abas deslizam até o lugar novo.
  useFlip(navRef, order.map((t) => `${t.key}:${groupOf(t) ?? ''}`).join(','), dragKey)

  function moveTo(key: number, target: DropTarget) {
    if (target.kind === 'split') return
    if (target.kind === 'group') return props.onReorder(key, null, target.group)
    if (target.kind === 'loose') return props.onReorder(key, null, null)
    if (target.kind === 'before') return props.onReorder(key, target.key, null)
    // Embaixo de X: antes da aba seguinte do mesmo grupo de X (pulando a arrastada), ou no fim desse grupo.
    const ref = order.find((t) => t.key === target.key)
    if (!ref) return
    const group = groupOf(ref)
    const next = order.slice(order.indexOf(ref) + 1).find((t) => t.key !== key && groupOf(t) === group)
    props.onReorder(key, next?.key ?? null, group)
  }

  /**
   * Abas de uma lista (grupo ou soltas), no jeito de file tree: a aberta por outra fica recuada sob a mãe, com um
   * fio até ela que acende no hover; a mãe tem o chevron que recolhe as filhas.
   */
  const renderIndented = (list: readonly Tab[]) =>
    treeRows(list, shut, active).map((row) => {
      if (row.level === 0) return renderTab(row.tab, row)
      return (
        <div key={row.tab.key} className="group/branch relative" style={{ marginLeft: row.level * 12 }}>
          <span
            aria-hidden
            className="pointer-events-none absolute -top-1.5 bottom-2 -left-1 border-l border-hairline transition-colors duration-150 group-hover/branch:border-muted motion-reduce:transition-none"
          />
          {renderTab(row.tab, row)}
        </div>
      )
    })

  const renderTab = (tab: Tab, row?: TreeRow<Tab>) => {
    const index = tabs.indexOf(tab)
    const { cwd, git } = info(tab.key)
    const folder = cwd ?? tab.cwd
    const agent = props.agents?.get(tab.key)
    const label = tabLabel(tab, props.shellName, agent != null && agent !== 'off')
    // Linha de status das abas com o Claude rodando: o que ele faz agora e, com plano no coord, as etapas.
    const live = agent && agent !== 'off' ? agent : null
    const task = live ? props.tasks?.get(tab.key) : undefined
    const server = props.servers?.get(tab.key)
    const said = live ? marksText(props.marks?.get(tab.key)) : []
    const liveServer = live ? props.servers?.get(tab.key) : undefined
    if (liveServer && (liveServer.status === 'up' || liveServer.status === 'starting')) {
      said.push(`servidor ${liveServer.status === 'up' ? 'no ar' : 'subindo'}`)
    }
    const isActive = tab.key === active
    const partner = props.partnerOf(tab.key)
    const account = props.accounts?.get(tab.key)
    if (account) said.push(`conta ${account.name}`)
    return (
      <TabMenu
        key={tab.key}
        vertical
        first={index === 0}
        last={index === tabs.length - 1}
        alone={tabs.length === 1}
        canPin={!!cwd && !isPinned(profile, cwd)}
        groups={props.groups.filter((g) => g.id !== tab.group)}
        inGroup={!!tab.group}
        split={partner != null}
        canSplitWithActive={active != null && tab.key !== active && partner !== active}
        splitTargets={tabs
          .filter((t) => t.key !== tab.key && t.key !== partner)
          .map((t) => ({ key: t.key, title: t.title }))}
        onAction={(action) => runTabAction(tab, action)}
        trigger={
          <div
            className="group/row relative flex max-h-34 animate-row-in flex-col gap-1 overflow-hidden rounded-[10px] p-2.5 text-[12px] text-muted [transition:background-color_140ms_ease-out,color_140ms_ease-out,box-shadow_200ms_ease-out,scale_300ms_var(--spring)] hover:bg-surface-hover active:scale-[0.98] active:duration-60 data-active:bg-bg data-active:text-text data-active:shadow-tab data-closing:pointer-events-none data-closing:max-h-0 data-closing:py-0 data-closing:opacity-0 data-closing:[transition:max-height_180ms_var(--spring-soft),padding_180ms_var(--spring-soft),opacity_120ms_ease-out,translate_180ms_var(--spring-soft)] data-closing:-translate-x-2 motion-reduce:animate-none motion-reduce:active:scale-100 motion-reduce:data-closing:translate-x-0 data-dragging:pointer-events-none data-dragging:z-10 data-dragging:bg-bg data-dragging:text-text data-dragging:shadow-pop data-dragging:[transition:box-shadow_200ms_ease-out] data-dragging:animate-none"
            data-active={isActive || undefined}
            data-closing={closing.has(tab.key) || undefined}
            data-dragging={dragKey === tab.key || undefined}
            onAuxClick={(e) => e.button === 1 && onClose(tab.key)}
            {...handlers(tab.key)}
          />
        }
      >
        <button
          type="button"
          className="absolute inset-0 rounded-lg outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
          aria-current={isActive ? 'page' : undefined}
          aria-label={[label, folder, tab.parent != null && `aberta pela aba ${tab.parent}`, ...said]
            .filter(Boolean)
            .join(', ')}
          // A linha dos selos não recebe o mouse (o botão cobre o cartão): o que eles dizem vai na dica.
          title={[...said, 'Duplo clique para renomear'].join('\n')}
          onClick={() => onActivate(tab.key)}
          onDoubleClick={() => setRenaming(tab.key)}
        />
        {props.managers?.has(tab.key) && (
          <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[10px] bg-claude/10">
            <span className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-claude" />
          </span>
        )}
        {account && <AccountRing tone={account.tone} />}
        {/*
          Cartão de duas linhas em todas as abas: o título e, embaixo, pasta · branch. O diff não cabe junto na
          largura da lateral: o da aba ativa fica na barra de status (ou no topo, sem ela).
        */}
        <span className="pointer-events-none flex items-center gap-2.5 pr-6">
          <TabKindIcon kind={tab.kind} shell={tab.shell} size={16} agent={agent} />
          {renaming === tab.key ? (
            <TabNameInput
              value={tab.label ?? ''}
              placeholder={tabLabel({ ...tab, label: undefined }, props.shellName)}
              onDone={(name) => {
                setRenaming(null)
                if (name !== undefined) props.onRename(tab.key, name)
              }}
            />
          ) : (
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{label}</span>
          )}
          {props.managers?.has(tab.key) && (
            <span className="flex-none rounded-full bg-claude/20 px-1.5 text-[10.5px] leading-4 font-semibold text-claude">
              Gerente
            </span>
          )}
          {row?.collapsed && (
            // Filhas recolhidas: quantas são e, se alguma pede você, no tom do Claude.
            <span
              className={`flex-none rounded-full bg-surface-hover px-1.5 text-[10.5px] leading-4 tabular-nums ${
                row.hidden.some((t) => {
                  const a = props.agents?.get(t.key)
                  return a != null && a !== 'off' && needsAttention(a)
                })
                  ? 'font-semibold text-claude'
                  : ''
              }`}
            >
              +{row.descendants}
            </span>
          )}
          {props.broadcasting?.has(tab.key) && (
            <Radio size={13} className="flex-none text-accent" aria-label="Recebendo o que é digitado" role="img" />
          )}
          {partner != null && (
            <Columns2 size={13} className="flex-none opacity-70" aria-label="Em tela dividida" role="img" />
          )}
          <SessionMarks
            marks={live ? props.marks?.get(tab.key) : undefined}
            server={live ? props.servers?.get(tab.key) : undefined}
          />
          {renderAlert?.(tab.key)}
        </span>
        <span className="pointer-events-none flex min-w-0 items-center gap-1.5 pl-6.5 text-[11.5px]">
          {folder ? (
            // Com pouco espaço, a pasta encolhe antes do branch.
            <span className="min-w-0 shrink-[2] truncate" title={folder}>
              {folderName(folder)}
            </span>
          ) : (
            // Sem pasta (Claude Code recém-aberto): o estado no lugar, para o cartão manter as duas linhas.
            // Antes do primeiro hook o Claude ainda está abrindo.
            <span className="min-w-0 truncate">{live ? AGENT_LABEL[live] : 'Iniciando…'}</span>
          )}
          {git && (
            <>
              <span aria-hidden className="flex-none opacity-50">
                ·
              </span>
              {/* Sem o ícone: o "·" já separa, e no cartão estreito o espaço vai para o nome do branch. */}
              <GitBranch git={git} className="min-w-0 [&>span:first-of-type]:min-w-[3ch] [&>svg:first-child]:hidden" />
            </>
          )}
        </span>
        {live && (
          <span
            className="pointer-events-none flex min-w-0 items-center gap-1.5 pl-6.5 text-[11.5px]"
            title={
              task
                ? `${
                    task.titulo
                      ? `${task.titulo}
`
                      : ''
                  }${progressLabel(task)}${
                    task.atual
                      ? `
Agora: ${task.atual}`
                      : ''
                  }`
                : undefined
            }
          >
            <span className={`flex-none ${needsAttention(live) ? 'font-medium text-text' : ''}`}>
              {AGENT_LABEL[live]}
            </span>
            {task && (
              <>
                <span aria-hidden className="flex-none opacity-50">
                  ·
                </span>
                <span className="flex-none tabular-nums">
                  {task.done}/{task.total}
                </span>
                <span
                  role="progressbar"
                  aria-label="Etapas do plano"
                  aria-valuemin={0}
                  aria-valuemax={task.total}
                  aria-valuenow={task.done}
                  className="h-[3px] w-6 flex-none overflow-hidden rounded-full bg-border"
                >
                  <span
                    className="block h-full rounded-full bg-claude [transition:width_300ms_var(--spring-soft)] motion-reduce:transition-none"
                    style={{ width: `${Math.round((task.done / task.total) * 100)}%` }}
                  />
                </span>
                {task.atual && <span className="min-w-0 truncate">{task.atual}</span>}
              </>
            )}
          </span>
        )}
        {server && (
          <ServerCardLine
            info={server}
            onOpen={openLink}
            onJumpError={props.onServerError && (() => props.onServerError?.(tab.key))}
          />
        )}
        {tab.note && (
          // A nota numa linha: a última linha é o progresso mais recente (o Claude junta com `termo nota --add`).
          <span className="pointer-events-none flex min-w-0 items-center gap-1.5 pl-6.5 text-[11.5px]" title={tab.note}>
            <StickyNote aria-hidden size={11} className="flex-none opacity-70" />
            <span className="min-w-0 truncate">{lastLine(tab.note)}</span>
          </span>
        )}
        {row != null && row.descendants > 0 && (
          // Chevron da mãe, na calha sob o ícone (onde o fio das filhas começa), como no File Tree.
          <button
            type="button"
            data-no-drag
            className="absolute top-[33px] left-0 grid size-4 place-items-center rounded text-muted outline-none transition-colors duration-150 hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none"
            aria-expanded={!row.collapsed}
            aria-label={`${row.collapsed ? 'Mostrar' : 'Recolher'} ${
              row.descendants === 1 ? 'a aba aberta' : `as ${row.descendants} abas abertas`
            } por ${label}`}
            title={row.collapsed ? 'Mostrar as abas abertas por esta' : 'Recolher as abas abertas por esta'}
            onClick={(e) => {
              e.stopPropagation()
              toggleShut(tab.key)
            }}
          >
            <ChevronRight
              aria-hidden
              size={12}
              className={`transition-transform duration-200 [transition-timing-function:var(--spring-soft)] motion-reduce:transition-none ${
                row.collapsed ? '' : 'rotate-90'
              }`}
            />
          </button>
        )}
        <Button
          className={CARD_CLOSE}
          data-no-drag
          tabIndex={-1}
          aria-label={`Fechar ${label}`}
          onClick={() => onClose(tab.key)}
        >
          <X size={12} />
        </Button>
      </TabMenu>
    )
  }

  const renderRailTab = (tab: Tab) => {
    const index = tabs.indexOf(tab)
    const { cwd } = info(tab.key)
    const railAgent = props.agents?.get(tab.key)
    const label = tabLabel(tab, props.shellName, railAgent != null && railAgent !== 'off')
    const isActive = tab.key === active
    const partner = props.partnerOf(tab.key)
    const account = props.accounts?.get(tab.key)
    return (
      <TabMenu
        key={tab.key}
        vertical
        first={index === 0}
        last={index === tabs.length - 1}
        alone={tabs.length === 1}
        canPin={!!cwd && !isPinned(profile, cwd)}
        groups={props.groups.filter((g) => g.id !== tab.group)}
        inGroup={!!tab.group}
        split={partner != null}
        canSplitWithActive={active != null && tab.key !== active && partner !== active}
        splitTargets={tabs
          .filter((t) => t.key !== tab.key && t.key !== partner)
          .map((t) => ({ key: t.key, title: t.title }))}
        onAction={(action) => runTabAction(tab, action)}
        trigger={
          <div
            className="relative grid size-10 flex-none animate-row-in place-items-center rounded-[10px] text-muted [transition:background-color_140ms_ease-out,color_140ms_ease-out,box-shadow_200ms_ease-out,scale_300ms_var(--spring),opacity_120ms_ease-out] hover:bg-surface-hover hover:text-text active:scale-[0.94] active:duration-60 data-active:bg-bg data-active:text-text data-active:shadow-tab data-closing:pointer-events-none data-closing:scale-75 data-closing:opacity-0 motion-reduce:animate-none motion-reduce:active:scale-100 data-dragging:pointer-events-none data-dragging:z-10 data-dragging:bg-bg data-dragging:shadow-pop data-dragging:animate-none"
            data-active={isActive || undefined}
            data-closing={closing.has(tab.key) || undefined}
            data-dragging={dragKey === tab.key || undefined}
            onAuxClick={(e) => e.button === 1 && onClose(tab.key)}
            {...handlers(tab.key)}
          />
        }
      >
        <button
          type="button"
          className="absolute inset-0 rounded-[10px] outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
          aria-current={isActive ? 'page' : undefined}
          aria-label={`${label}${cwd ? `, ${cwd}` : ''}`}
          title={`${label}${cwd ? `\n${cwd}` : ''}${account ? `\nConta ${account.name}` : ''}${partner != null ? '\nEm tela dividida' : ''}`}
          onClick={() => onActivate(tab.key)}
        />
        {props.managers?.has(tab.key) && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[10px] bg-claude/10 ring-1 ring-claude/60 ring-inset"
          />
        )}
        {account && <AccountRing tone={account.tone} />}
        <span className="pointer-events-none">
          <TabKindIcon kind={tab.kind} shell={tab.shell} size={18} agent={railAgent} />
        </span>
        {partner != null && (
          <span
            aria-hidden
            className="pointer-events-none absolute right-1 bottom-1 size-1.5 rounded-full bg-accent"
            title="Em tela dividida"
          />
        )}
        {props.broadcasting?.has(tab.key) && (
          <Radio aria-hidden size={10} className="pointer-events-none absolute bottom-1 left-1 text-accent" />
        )}
        {renderAlert && (
          <span className="pointer-events-none absolute -top-1 -right-1 scale-90">{renderAlert(tab.key)}</span>
        )}
      </TabMenu>
    )
  }

  const profileDots = (vertical: boolean) => (
    <div
      // Aberta, na mesma altura (h-10) e linha da barra de status: o rodapé lê como uma faixa só.
      className={`flex flex-none items-center justify-center gap-1 ${vertical ? 'flex-col py-2' : 'h-10'}`}
      role="toolbar"
      aria-label="Perfis"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
    >
      {profiles.map((p) => {
        const current = p.id === profile.id
        return (
          <Tooltip key={p.id}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  className="grid h-6 min-w-6 place-items-center rounded-full px-1 outline-none hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
                  aria-label={`Perfil ${p.name}`}
                  aria-pressed={current}
                  onClick={() => props.onSwitchProfile(p.id)}
                />
              }
            >
              <span
                className={`block rounded-full [transition:width_350ms_var(--spring),height_350ms_var(--spring),opacity_150ms_ease-out] motion-reduce:transition-[opacity] ${
                  vertical
                    ? current
                      ? 'h-4 w-1.5'
                      : 'size-1.5 opacity-55'
                    : current
                      ? 'h-1.5 w-4'
                      : 'size-1.5 opacity-55'
                }`}
                style={{ background: profileColorCss(p.color) }}
              />
            </TooltipTrigger>
            <TooltipContent className={tooltip} side={vertical ? 'right' : 'top'} sideOffset={6}>
              {p.name}
            </TooltipContent>
          </Tooltip>
        )
      })}
      {profiles.length < MAX_PROFILES && (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className="grid size-6 place-items-center rounded-full text-muted outline-none hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
                aria-label="Novo perfil"
                onClick={props.onAddProfile}
              />
            }
          >
            <Plus aria-hidden size={12} />
          </TooltipTrigger>
          <TooltipContent className={tooltip} side={vertical ? 'right' : 'top'} sideOffset={6}>
            Novo perfil
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  )

  if (props.collapsed) {
    const loose = tabs.filter((t) => !t.group || !props.groups.some((g) => g.id === t.group))
    return (
      <aside
        className={`flex h-full ${SIDEBAR_WIDTH.collapsed} flex-none flex-col items-center px-2 select-none`}
        aria-label="Perfil e abas (minimizada)"
      >
        <div data-tauri-drag-region className="flex h-10 w-full flex-none items-center justify-center">
          <CollapseButton collapsed onClick={props.onToggleCollapsed} />
        </div>
        <nav
          ref={navRef}
          className="flex min-h-0 w-full flex-1 flex-col items-center overflow-x-hidden overflow-y-auto pb-2 [scrollbar-width:none]"
          aria-label="Abas do perfil"
        >
          <div key={profile.id} className={`flex flex-col items-center gap-1.5 ${slide} motion-reduce:animate-none`}>
            {profile.pinned.map((dir) => (
              <RailButton key={dir} label={`Abrir aba em ${folderName(dir)}`} onClick={() => onNew('shell', dir)}>
                <Folder aria-hidden size={15} />
              </RailButton>
            ))}
            <hr className="my-1 h-px w-6 flex-none border-0 bg-hairline" />
            {props.groups.map((group) => {
              const inside = tabs.filter((t) => t.group === group.id)
              return (
                <section
                  key={group.id}
                  className="flex flex-col items-center gap-1.5"
                  aria-label={`Grupo ${group.name}`}
                >
                  <div data-drop-group={group.id}>
                    <button
                      type="button"
                      className="grid h-4 w-8 place-items-center rounded outline-none hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
                      title={`${group.name} (${inside.length}) · clique para ${group.collapsed ? 'abrir' : 'recolher'}`}
                      aria-label={`Grupo ${group.name}, ${inside.length} aba(s)`}
                      aria-expanded={!group.collapsed}
                      onClick={() => props.onGroupToggle(group.id)}
                    >
                      <span className={`block h-0.5 rounded-full bg-muted ${group.collapsed ? 'w-2' : 'w-6'}`} />
                    </button>
                  </div>
                  {!group.collapsed && inside.map((tab) => renderRailTab(tab))}
                </section>
              )
            })}
            {loose.map((tab) => renderRailTab(tab))}
            <div data-drop-loose className="flex flex-col items-center">
              <NewShellMenu
                defaultShell={props.defaultShell}
                onPick={(kind, shellId, dir) => onNew(kind, dir, shellId)}
                cwd={active == null ? null : info(active).cwd}
                triggerClassName={RAIL_BUTTON}
                triggerLabel="Nova aba: escolher o modo"
              >
                <Plus aria-hidden size={15} />
              </NewShellMenu>
            </div>
          </div>
        </nav>
        {profileDots(true)}
      </aside>
    )
  }

  return (
    // Grade de 4px com margem de 6px: a borda esquerda do nome do perfil, dos blocos e das abas é a mesma,
    // e os blocos começam na mesma linha do topo do cartão do terminal.
    <aside
      className={`flex h-full ${SIDEBAR_WIDTH.open} flex-none flex-col px-2.5 select-none`}
      aria-label="Perfil e abas"
    >
      {/* Fica na altura da barra de título: o vazio arrasta a janela. */}
      <div data-tauri-drag-region className="flex h-10 flex-none items-center gap-1">
        <span key={profile.id} className="flex min-w-0 animate-fade-in motion-reduce:animate-none">
          <ProfileEditor
            profile={profile}
            canDelete={profiles.length > 1}
            onChange={props.onEditProfile}
            onDelete={props.onDeleteProfile}
          />
        </span>
        <span data-tauri-drag-region className="flex-1 self-stretch" />
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className="grid size-7 flex-none place-items-center rounded-[7px] text-muted outline-none hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
                aria-label="Agrupar abas por projeto"
                onClick={props.onGroupByProject}
              />
            }
          >
            <FolderTree aria-hidden size={15} />
          </TooltipTrigger>
          <TooltipContent className={tooltip} side="bottom" sideOffset={6}>
            Agrupar abas por projeto (as soltas)
          </TooltipContent>
        </Tooltip>
        <CollapseButton collapsed={false} onClick={props.onToggleCollapsed} />
      </div>

      <Scroller className="min-h-0 flex-1">
        <nav ref={navRef} className="flex flex-col pb-2" aria-label="Abas do perfil">
          {/* key no perfil: a troca remonta o conteúdo, que entra deslizando no sentido da troca. */}
          <div key={profile.id} className={`flex flex-col ${slide} motion-reduce:animate-none`}>
            {profile.pinned.length > 0 && (
              <>
                <p className={SECTION}>Fixadas</p>
                {profile.pinned.map((dir) => (
                  <div key={dir} className={`${ROW} animate-row-in motion-reduce:animate-none`}>
                    <button
                      type="button"
                      className="absolute inset-0 rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-accent"
                      title={`${dir}\nClique para abrir uma aba nesta pasta`}
                      aria-label={`Abrir aba em ${dir}`}
                      onClick={() => onNew('shell', dir)}
                    />
                    <Folder aria-hidden size={14} className="pointer-events-none flex-none" />
                    <span className="pointer-events-none min-w-0 flex-1 truncate">{folderName(dir)}</span>
                    <Button
                      className={ROW_CLOSE}
                      tabIndex={-1}
                      aria-label={`Desafixar ${dir}`}
                      onClick={() => props.onUnpin(dir)}
                    >
                      <X size={12} />
                    </Button>
                  </div>
                ))}
              </>
            )}

            {/* A linha que separa o que é fixo do que é aberto, como no Dia (sem fixadas, não há o que separar). */}
            {profile.pinned.length > 0 && <hr className="mx-1 my-2 h-px flex-none border-0 bg-hairline" />}

            <div className="flex flex-col gap-1.5">
              {props.groups.map((group) => {
                const inside = tabs.filter((t) => t.group === group.id)
                return (
                  <section key={group.id} className="flex flex-col gap-1.5" aria-label={`Grupo ${group.name}`}>
                    <div data-drop-group={group.id}>
                      <GroupHeader
                        group={group}
                        count={inside.length}
                        {...groupAgents(inside, props.agents)}
                        onToggle={() => props.onGroupToggle(group.id)}
                        onRename={(name) => props.onGroupRename(group.id, name)}
                        onDelete={() => props.onGroupDelete(group.id)}
                      />
                    </div>
                    {/* Abas do grupo recuadas, com um fio à esquerda ligando ao cabeçalho. */}
                    {!group.collapsed && inside.length > 0 && (
                      <div className="ml-3 flex flex-col gap-1.5 border-l border-hairline pl-1.5">
                        {renderIndented(inside)}
                      </div>
                    )}
                  </section>
                )
              })}
              {renderIndented(tabs.filter((t) => !t.group || !props.groups.some((g) => g.id === t.group)))}
              {/* Soltar aqui (ou no vão até ele) leva a aba para o fim das soltas, fora de qualquer grupo. */}
              <div data-drop-loose className="flex flex-col">
                <span className="flex items-center">
                  <Button
                    className={`${ROW} min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-accent`}
                    onClick={() => onNew('shell')}
                  >
                    <Plus aria-hidden size={14} /> Nova aba
                  </Button>
                  <NewShellMenu
                    defaultShell={props.defaultShell}
                    onPick={(kind, shellId, dir) => onNew(kind, dir, shellId)}
                    cwd={active == null ? null : info(active).cwd}
                    triggerClassName="grid size-7 flex-none place-items-center rounded-md text-muted outline-none hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent data-open:bg-surface-hover data-open:text-text"
                    triggerLabel="Nova aba em outro modo"
                  >
                    <ChevronDown aria-hidden size={13} />
                  </NewShellMenu>
                </span>
              </div>
            </div>
          </div>
        </nav>
      </Scroller>

      {/* Os pontos do rodapé trocam de perfil, como no Dia. */}
      {profileDots(false)}
    </aside>
  )
}

/** Quantos Claudes do grupo estão trabalhando (pensando ou trabalhando) e esperando você (pronto ou pedindo permissão). */
function groupAgents(inside: readonly Tab[], agents: ReadonlyMap<number, AgentState> | undefined) {
  let busy = 0
  let waiting = 0
  for (const t of inside) {
    const a = agents?.get(t.key)
    if (a === 'thinking' || a === 'working') busy++
    else if (a === 'waiting' || a === 'blocked' || a === 'done') waiting++
  }
  return { busy, waiting }
}

/** Borda suave na cor da conta do Claude da aba (a mesma cor do ponto da barra de título). */
function AccountRing({ tone }: { tone: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 rounded-[10px] border transition-[border-color] duration-200 motion-reduce:transition-none"
      style={{ borderColor: `color-mix(in srgb, ${tone} 45%, transparent)` }}
    />
  )
}

const YELLOW = 'var(--tone-yellow, var(--accent))'

/** O que os selos dizem, para o leitor de tela e a dica da aba. */
function marksText(marks: TabMarks | undefined): string[] {
  if (!marks) return []
  const parts: string[] = []
  if (marks.pending) parts.push(`${marks.pending} ${marks.pending === 1 ? 'arquivo' : 'arquivos'} sem commit`)
  if (marks.shared) parts.push(`${marks.shared} em comum com outra aba`)
  if (marks.unseen) parts.push('pronta, mas ninguém viu na tela')
  return parts
}

/**
 * Selos da aba com Claude, ao lado do nome: arquivos sem commit da sessão (• 3), outra aba mexeu nos mesmos
 * arquivos (embaralhar, amarelo), pronta sem ninguém ver na tela (alerta, amarelo) e servidor no ar (play).
 * Só desenho: o texto vai no rótulo e na dica do botão da aba. O servidor das abas sem Claude já tem a linha
 * própria no cartão.
 */
function SessionMarks({ marks, server }: { marks: TabMarks | undefined; server: ServerInfo | undefined }) {
  const up = server && (server.status === 'up' || server.status === 'starting')
  const pending = marks?.pending ?? 0
  if (!pending && !marks?.shared && !marks?.unseen && !up) return null
  return (
    <span aria-hidden className="flex flex-none items-center gap-1.5 text-[11px] tabular-nums">
      {pending > 0 && (
        <span className="inline-flex items-center gap-1 text-muted">
          <span className="size-1.5 rounded-full bg-current" />
          {pending}
        </span>
      )}
      {marks && marks.shared > 0 && <Shuffle size={12} style={{ color: YELLOW }} />}
      {marks?.unseen && <TriangleAlert size={12} style={{ color: YELLOW }} />}
      {up && <Play size={11} style={{ color: 'var(--tone-green, var(--accent))' }} />}
    </span>
  )
}
