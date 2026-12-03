import { Button } from '@ui-sdk/react/button'
import { Bot, ChevronRight, Cpu, RefreshCw } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useEffect, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { useDocumentVisible } from '../../lib/useDocumentVisible'
import { TabKindIcon } from '../tabs/TabKindIcon'
import { type CardStatus, statusOf, type TabSummary } from './board'
import {
  buildTabTree,
  descendantCount,
  memoryText,
  type ProcRow,
  procName,
  procsByPty,
  type TreeNode,
  visibleProcs,
} from './tree'

const STATUS: Record<CardStatus, { label: string; color: string }> = {
  working: { label: 'trabalhando', color: 'var(--accent)' },
  waiting: { label: 'esperando você', color: 'var(--tone-yellow, var(--accent))' },
  done: { label: 'terminou', color: 'var(--tone-green, var(--muted))' },
  idle: { label: 'pronta', color: 'var(--muted)' },
}

const sectionTitle = 'm-0 px-1 text-[11.5px] font-semibold tracking-[0.04em] text-muted uppercase'
const smallButton =
  'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent'
/** Linha da árvore no jeito de um file tree: do tamanho do conteúdo, compacta, realce só no que está sob o mouse. */
const rowBase =
  'flex h-6 w-fit max-w-full min-w-0 items-center gap-1.5 rounded-md px-1 text-left text-[13px] outline-none [transition:background-color_140ms_ease-out,color_140ms_ease-out] focus-visible:outline-2 focus-visible:outline-accent'

/**
 * Ramo aberto ou fechado: a altura anima (grid de 0fr a 1fr) e um fio vertical liga os filhos à linha de cima,
 * acendendo quando o mouse está no ramo. Fechado, o conteúdo fica inerte (fora do Tab e do leitor de tela).
 */
function Branch({ open, children, label }: { open: boolean; children: ReactNode; label?: string }) {
  return (
    <div
      className={`grid [transition:grid-template-rows_240ms_var(--spring-soft)] motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      inert={!open}
    >
      <div className="min-h-0 overflow-hidden">
        {/* biome-ignore lint/a11y/useSemanticElements: grupo de itens da árvore (role group), não um formulário */}
        <ul
          role="group"
          aria-label={label}
          className="group/branch relative m-0 flex list-none flex-col gap-1 p-0 py-1 pl-5"
        >
          <span
            aria-hidden
            className="pointer-events-none absolute top-1 bottom-1 left-[9px] w-px rounded-md bg-border [transition:background-color_300ms_ease-in-out] group-hover/branch:bg-muted"
          />
          {children}
        </ul>
      </div>
    </div>
  )
}

function Chevron({ open, hidden }: { open: boolean; hidden?: boolean }) {
  return (
    <ChevronRight
      aria-hidden
      size={12}
      className={`flex-none text-muted [transition:rotate_220ms_var(--spring)] motion-reduce:transition-none ${open ? 'rotate-90' : ''} ${hidden ? 'invisible' : ''}`}
    />
  )
}

/** Estado da aba numa palavra: o do Claude, ou o do servidor nas abas de shell. */
function tabState(tab: TabSummary): { label: string; color: string } | null {
  if (tab.kind === 'claude' || tab.agent) return STATUS[statusOf(tab.agent, null)]
  if (tab.server) return { label: tab.server, color: 'var(--tone-green, var(--accent))' }
  return null
}

/** Setas ↑↓ andam pelas linhas, ←→ recolhem e abrem, Enter vai para a aba (o clique do botão). */
function onTreeKey(e: KeyboardEvent<HTMLElement>, toggle: (key: number, open: boolean) => void) {
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-tree-row]')]
  const at = rows.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  const row = rows[at]
  const move = (i: number) => rows[Math.max(0, Math.min(rows.length - 1, i))]?.focus()
  if (e.key === 'ArrowDown') move(at + 1)
  else if (e.key === 'ArrowUp') move(at - 1)
  else if (e.key === 'Home') move(0)
  else if (e.key === 'End') move(rows.length - 1)
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && row.dataset.treeKey) {
    const open = row.getAttribute('aria-expanded')
    if (open == null) return
    if (e.key === 'ArrowRight' && open === 'true') move(at + 1)
    else toggle(Number(row.dataset.treeKey), e.key === 'ArrowRight')
  } else return
  e.preventDefault()
}

/** Processos em árvore (pai e filhos), a partir da lista em pré-ordem. */
function ProcTree({ rows, parent }: { rows: readonly ProcRow[]; parent: number }) {
  const mine = rows.filter((r) => r.parent === parent)
  return (
    <>
      {mine.map((p) => {
        const kids = rows.some((r) => r.parent === p.pid)
        const mem = memoryText(p.memory)
        return (
          <li key={p.pid} role="none" className="flex min-w-0 flex-col">
            <div
              role="treeitem"
              aria-selected={false}
              tabIndex={-1}
              data-tree-row
              className={`${rowBase} cursor-default text-muted hover:bg-surface-hover hover:text-text`}
              title={`${p.name} · pid ${p.pid}${mem ? ` · ${mem} de memória` : ''}`}
            >
              <Cpu aria-hidden size={13} className="flex-none opacity-80" />
              <span className="min-w-0 truncate text-text">{procName(p.name)}</span>
              {p.ports.length > 0 && (
                <span className="flex-none tabular-nums" style={{ color: 'var(--accent)' }}>
                  {p.ports.map((n) => `:${n}`).join(' ')}
                </span>
              )}
              <span className="flex-none text-[11.5px] tabular-nums">
                {p.pid}
                {mem && ` · ${mem}`}
              </span>
            </div>
            {kids && (
              <Branch open>
                <ProcTree rows={rows} parent={p.pid} />
              </Branch>
            )}
          </li>
        )
      })}
    </>
  )
}

interface NodeProps {
  node: TreeNode
  level: number
  procs: Map<number, ProcRow[]> | null
  collapsed: ReadonlySet<number>
  expandedProcs: ReadonlySet<number>
  onToggle: (key: number, open: boolean) => void
  onMoreProcs: (key: number) => void
  onGoTo: (key: number) => void
}

function NodeRow(props: NodeProps) {
  const { node, level, procs, collapsed } = props
  const tab = node.tab
  const rows = tab?.ptyId != null ? (procs?.get(tab.ptyId) ?? []) : []
  const { rows: shown, hidden } = visibleProcs(rows, props.expandedProcs.has(node.key))
  const expandable = node.children.length > 0 || rows.length > 0
  const open = !collapsed.has(node.key)
  const state = tab && tabState(tab)
  const below = descendantCount(node)
  const loadingProcs = procs == null && tab?.ptyId != null

  const toggle = (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    props.onToggle(node.key, !open)
  }
  // Raiz dos processos da aba: o pai dos de nível 1 (o shell).
  const shellPid = rows.find((r) => r.depth === 1)?.parent

  return (
    <li role="none" className="flex min-w-0 flex-col">
      {tab ? (
        <div className="flex min-w-0 items-center">
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            className={`grid size-5 flex-none place-items-center rounded-md hover:bg-surface-hover ${expandable ? '' : 'pointer-events-none'}`}
            onClick={toggle}
          >
            <Chevron open={open} hidden={!expandable} />
          </button>
          <button
            type="button"
            data-tree-row
            data-tree-key={node.key}
            role="treeitem"
            aria-level={level}
            aria-selected={false}
            aria-expanded={expandable ? open : undefined}
            className={`${rowBase} text-text hover:bg-surface-hover`}
            title={`${tab.title} · aba ${tab.num}${tab.cwd ? ` · ${tab.cwd}` : ''} · Enter ou clique para ir até ela`}
            onClick={() => props.onGoTo(node.key)}
          >
            {tab.manager ? (
              <Bot aria-hidden size={14} className="flex-none" style={{ color: 'var(--claude)' }} />
            ) : (
              <TabKindIcon kind={tab.kind} size={13} className="flex-none" />
            )}
            <span className={`min-w-0 truncate ${tab.manager ? 'font-semibold' : ''}`}>
              {tab.manager ? `Gerente · ${tab.title}` : tab.title}
            </span>
            <span className="flex-none text-[11.5px] text-muted tabular-nums">aba {tab.num}</span>
            {state && (
              <span className="flex min-w-0 flex-none items-center gap-1 text-[11.5px] text-muted">
                <span className="size-1.5 flex-none rounded-full" style={{ background: state.color }} />
                <span className="max-w-[180px] truncate">{state.label}</span>
              </span>
            )}
            {below > 0 && !open && (
              <span className="flex-none rounded-md bg-surface-hover px-1 text-[11px] text-muted tabular-nums">
                +{below} {below === 1 ? 'aba' : 'abas'}
              </span>
            )}
          </button>
        </div>
      ) : (
        <div className="flex min-w-0 items-center">
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            className="grid size-5 flex-none place-items-center rounded-md hover:bg-surface-hover"
            onClick={toggle}
          >
            <Chevron open={open} />
          </button>
          <div
            data-tree-row
            data-tree-key={node.key}
            role="treeitem"
            aria-selected={false}
            tabIndex={-1}
            aria-level={level}
            aria-expanded={open}
            className={`${rowBase} text-muted`}
            title="A aba que abriu estas já foi fechada"
          >
            <span className="size-[13px] flex-none rounded-full border border-dashed border-muted" aria-hidden />
            <span className="truncate italic">aba {node.key} (fechada)</span>
          </div>
        </div>
      )}

      {(expandable || loadingProcs) && (
        <Branch open={open} label={tab ? `Dentro da aba ${tab.num}` : undefined}>
          {loadingProcs && (
            <li aria-hidden className="flex h-6 items-center px-1">
              <span className="h-2.5 w-36 animate-pulse rounded bg-surface-hover motion-reduce:animate-none" />
            </li>
          )}
          {shown.length > 0 && shellPid != null && <ProcTree rows={shown} parent={shellPid} />}
          {hidden > 0 && (
            <li role="none">
              <button
                type="button"
                className={`${rowBase} text-[12px] text-muted hover:bg-surface-hover hover:text-text`}
                onClick={() => props.onMoreProcs(node.key)}
              >
                +{hidden} {hidden === 1 ? 'processo' : 'processos'}
              </button>
            </li>
          )}
          {node.children.map((c) => (
            <NodeRow key={c.key} {...props} node={c} level={level + 1} />
          ))}
        </Branch>
      )}
    </li>
  )
}

/** Vista "Árvore" das Sessões: o Gerente, as abas sob a que as abriu e os processos de cada uma. */
export function TabTree({
  tabs,
  active,
  onGoTo,
  onManager,
}: {
  tabs: readonly TabSummary[]
  /** A página está aberta: só então lê os processos, a cada `POLL_MS`. */
  active: boolean
  onGoTo: (key: number) => void
  onManager: () => void
}) {
  const [procs, setProcs] = useState<Map<number, ProcRow[]> | null>(null)
  const [procError, setProcError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set())
  const [expandedProcs, setExpandedProcs] = useState<ReadonlySet<number>>(new Set())

  const load = async () => {
    setLoading(true)
    try {
      const [list, ports] = await Promise.all([ipc.tabProcesses(), ipc.portList().catch(() => [])])
      setProcs(procsByPty(list, ports))
      setProcError(null)
    } catch (err) {
      setProcError(String(err))
    } finally {
      setLoading(false)
    }
  }
  const shown = useDocumentVisible()
  // biome-ignore lint/correctness/useExhaustiveDependencies: `load` só usa setters
  useEffect(() => {
    if (!active || !shown) return
    void load()
    const timer = window.setInterval(() => void load(), 4000)
    return () => window.clearInterval(timer)
  }, [active, shown])

  const tree = buildTabTree(tabs)
  const toggle = (key: number, open: boolean) =>
    setCollapsed((s) => {
      const next = new Set(s)
      if (open) next.delete(key)
      else next.add(key)
      return next
    })
  const node = (n: TreeNode) => (
    <NodeRow
      key={n.key}
      node={n}
      level={1}
      procs={procError ? new Map() : procs}
      collapsed={collapsed}
      expandedProcs={expandedProcs}
      onToggle={toggle}
      onMoreProcs={(key) => setExpandedProcs((s) => new Set(s).add(key))}
      onGoTo={onGoTo}
    />
  )
  // Nós que abrem e fecham (com filhas ou processos), para o "Expandir/Recolher tudo".
  const branchKeys: number[] = []
  const walk = (n: TreeNode) => {
    const ptyId = n.tab?.ptyId
    if (n.children.length > 0 || (ptyId != null && (procs?.get(ptyId)?.length ?? 0) > 0)) branchKeys.push(n.key)
    n.children.forEach(walk)
  }
  for (const r of [...tree.linked, ...tree.loose]) walk(r)
  const allOpen = branchKeys.every((k) => !collapsed.has(k))
  const procCount = procs ? [...procs.values()].reduce((n, l) => n + l.length, 0) : null
  const linkedCount = tabs.filter((t) => t.parent != null).length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p className="m-0 min-w-0 flex-1 text-[12.5px] text-muted">
          {tabs.length} {tabs.length === 1 ? 'aba' : 'abas'} · {linkedCount}{' '}
          {linkedCount === 1 ? 'aberta por outra' : 'abertas por outras'}
          {procCount != null && ` · ${procCount} ${procCount === 1 ? 'processo' : 'processos'}`}
        </p>
        {!tree.hasManager && (
          <Button className={smallButton} onClick={onManager} title="Abre a aba do Claude com o agente sessoes">
            <Bot aria-hidden size={13} /> Abrir o Gerente
          </Button>
        )}
      </div>

      {procError && (
        <div
          className="flex items-center gap-2 rounded-[10px] border border-border px-3 py-2 text-[12.5px] text-muted"
          role="alert"
        >
          <span className="min-w-0 flex-1">Não deu para ler os processos das abas. As abas continuam abaixo.</span>
          <Button className={smallButton} onClick={() => void load()} disabled={loading}>
            <RefreshCw aria-hidden size={13} className={loading ? 'animate-spin motion-reduce:animate-none' : ''} />
            Tentar de novo
          </Button>
        </div>
      )}

      {!tree.hasLinks && (
        <p className="m-0 rounded-[10px] border border-dashed border-border px-3 py-2.5 text-[12.5px] text-muted">
          Nenhuma aba abriu outra ainda. Quando um Claude rodar <code className="text-text">termo run</code>,{' '}
          <code className="text-text">termo open</code> ou <code className="text-text">termo claude</code>, a aba nova
          aparece aqui, sob a que a abriu.
        </p>
      )}

      {tabs.length > 0 && (
        <div className="relative rounded-[12px] border border-border bg-surface px-2 pt-2 pb-10">
          <div
            role="tree"
            aria-label="Árvore das abas"
            tabIndex={-1}
            onKeyDown={(e) => onTreeKey(e, toggle)}
            className="flex flex-col gap-3"
          >
            {tree.linked.length > 0 && (
              <ul role="none" className="m-0 flex list-none flex-col gap-1 p-0">
                {tree.linked.map(node)}
              </ul>
            )}
            {tree.loose.length > 0 && (
              <section className="flex flex-col gap-1" aria-label="Abas sem vínculo">
                {tree.linked.length > 0 && <h3 className={sectionTitle}>Sem vínculo</h3>}
                <ul role="none" className="m-0 flex list-none flex-col gap-1 p-0">
                  {tree.loose.map(node)}
                </ul>
              </section>
            )}
          </div>
          <Button
            className={`${smallButton} absolute right-2 bottom-2`}
            onClick={() => setCollapsed(allOpen ? new Set(branchKeys) : new Set())}
          >
            {allOpen ? 'Recolher tudo' : 'Expandir tudo'}
          </Button>
        </div>
      )}
    </div>
  )
}
