/**
 * Árvore das abas (vista "Árvore" das Sessões): a aba do Gerente no topo, cada aba sob a que a abriu
 * (`termo run/open/claude` de dentro dela) e, sob cada aba, os processos do Windows que rodam nela.
 */
import type { TabSummary } from './board'

/** O que `tab_processes` devolve (src-tauri/src/ports.rs). */
export interface TabProcess {
  ptyId: number
  pid: number
  /** Pid do pai: o shell da aba (nível 1) ou outro processo da lista. */
  parent: number
  name: string
  /** 1 = aberto direto pelo shell da aba. */
  depth: number
  /** Working set em bytes; 0 quando não deu para ler. */
  memory: number
}

/** Uma linha de processo, já com as portas em que escuta. */
export interface ProcRow extends TabProcess {
  ports: number[]
}

export interface TreeNode {
  key: number
  /** `null`: a aba que abriu as de baixo já fechou. */
  tab: TabSummary | null
  children: TreeNode[]
}

export interface TabTree {
  /** Raízes com filhos (o Gerente primeiro), na ordem das abas. */
  linked: TreeNode[]
  /** Abas que ninguém abriu e que não abriram nenhuma. */
  loose: TreeNode[]
  /** Alguma aba foi aberta por outra. */
  hasLinks: boolean
  /** Há uma aba do Gerente aberta. */
  hasManager: boolean
}

/** Monta a árvore pelas mães (`parent`). Mãe fechada vira um nó sem aba; ciclos (dados velhos) são cortados. */
export function buildTabTree(tabs: readonly TabSummary[]): TabTree {
  const byKey = new Map(tabs.map((t) => [t.key, t]))
  const nodes = new Map<number, TreeNode>()
  const node = (key: number): TreeNode => {
    let n = nodes.get(key)
    if (!n) {
      n = { key, tab: byKey.get(key) ?? null, children: [] }
      nodes.set(key, n)
    }
    return n
  }
  // Mãe efetiva: a do campo, se não fechar um ciclo.
  const parentOf = (t: TabSummary): number | null => {
    const p = t.parent
    if (p == null || p === t.key) return null
    const seen = new Set([t.key])
    for (let at: number | null | undefined = p; at != null; at = byKey.get(at)?.parent) {
      if (seen.has(at)) return null
      seen.add(at)
    }
    return p
  }
  const roots: TreeNode[] = []
  let hasLinks = false
  for (const t of tabs) {
    const n = node(t.key)
    const p = parentOf(t)
    if (p == null) {
      roots.push(n)
      continue
    }
    hasLinks = true
    const mother = node(p)
    mother.children.push(n)
    // Mãe fechada entra como raiz na posição do primeiro filho.
    if (!mother.tab && !roots.includes(mother)) roots.push(mother)
  }
  const manager = roots.find((r) => r.tab?.manager)
  const ordered = manager ? [manager, ...roots.filter((r) => r !== manager)] : roots
  return {
    linked: ordered.filter((r) => r.children.length > 0 || r === manager),
    loose: ordered.filter((r) => r.children.length === 0 && r !== manager),
    hasLinks,
    hasManager: tabs.some((t) => t.manager),
  }
}

/** Processos de cada terminal (`ptyId`), em pré-ordem, com as portas de cada pid. */
export function procsByPty(
  procs: readonly TabProcess[],
  ports: readonly { pid: number; port: number }[] = [],
): Map<number, ProcRow[]> {
  const portsOf = new Map<number, number[]>()
  for (const p of ports) {
    const list = portsOf.get(p.pid) ?? []
    if (!list.includes(p.port)) list.push(p.port)
    portsOf.set(p.pid, list)
  }
  const out = new Map<number, ProcRow[]>()
  for (const p of procs) {
    const list = out.get(p.ptyId) ?? []
    list.push({ ...p, ports: (portsOf.get(p.pid) ?? []).sort((a, b) => a - b) })
    out.set(p.ptyId, list)
  }
  return out
}

/** Quantos processos a aba mostra recolhida; com até `MAX_PROCS`, todos. */
export const SHOWN_PROCS = 5
export const MAX_PROCS = 8

/** Os processos visíveis e quantos ficaram de fora (pré-ordem: um filho nunca aparece sem o pai). */
export function visibleProcs(rows: readonly ProcRow[], expanded: boolean): { rows: ProcRow[]; hidden: number } {
  if (expanded || rows.length <= MAX_PROCS) return { rows: [...rows], hidden: 0 }
  return { rows: rows.slice(0, SHOWN_PROCS), hidden: rows.length - SHOWN_PROCS }
}

/** `312 MB`, `1,4 GB`; vazio quando não se sabe. */
export function memoryText(bytes: number): string {
  if (!bytes) return ''
  const mb = bytes / (1024 * 1024)
  if (mb < 1024) return `${Math.max(1, Math.round(mb))} MB`
  return `${(mb / 1024).toFixed(1).replace('.', ',')} GB`
}

/** Nome do executável sem o `.exe`. */
export function procName(name: string): string {
  return name.replace(/\.exe$/i, '') || 'processo'
}

/** Quantas abas há debaixo de um nó (filhas, netas...). */
export function descendantCount(n: TreeNode): number {
  return n.children.reduce((sum, c) => sum + 1 + descendantCount(c), 0)
}
