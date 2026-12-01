/**
 * Partes puras do histórico do git no painel de revisão: tipos do backend (src-tauri/src/gitlog.rs),
 * o desenho do grafo, as refs de cada commit e a data relativa.
 */
import type { FileStatus } from './diff'

export interface Commit {
  hash: string
  parents: string[]
  author: string
  /** Segundos desde 1970. */
  date: number
  /** Refs completas: `HEAD -> refs/heads/main`, `tag: refs/tags/v1`, `refs/remotes/origin/main`. */
  refs: string[]
  subject: string
}

export interface LogPage {
  root: string
  branch: string | null
  commits: Commit[]
  hasMore: boolean
}

export interface CommitFile {
  path: string
  status: FileStatus
  added: number
  removed: number
  binary: boolean
}

export interface CommitDetail {
  message: string
  files: CommitFile[]
  omitted: number
}

export interface Stash {
  index: number
  hash: string
  date: number
  message: string
}

/** Pedaço de linha numa metade da linha do grafo, da coluna `from` (em cima) à `to` (embaixo). */
export interface GraphEdge {
  from: number
  to: number
  color: number
  half: 'top' | 'bottom'
}

export interface GraphRow {
  /** Coluna da bolinha. */
  lane: number
  color: number
  edges: GraphEdge[]
  /** Colunas usadas na linha, para a largura do desenho. */
  width: number
}

/**
 * Colunas e linhas do grafo, uma entrada por commit, na ordem do `git log --topo-order`. Cada coluna
 * guarda o commit que ela espera; quando ele chega, as colunas que o esperavam se juntam nele. A
 * entrada de uma linha não depende das seguintes: carregar mais páginas não redesenha o que já está.
 */
export function layoutGraph(commits: readonly Pick<Commit, 'hash' | 'parents'>[]): GraphRow[] {
  const lanes: ({ hash: string; color: number } | null)[] = []
  let nextColor = 0
  const free = () => {
    const i = lanes.indexOf(null)
    return i < 0 ? lanes.length : i
  }
  return commits.map(({ hash, parents }) => {
    const edges: GraphEdge[] = []
    const waiting = lanes.flatMap((l, i) => (l?.hash === hash ? [i] : []))
    const lane = waiting[0] ?? free()
    const color = lanes[lane]?.hash === hash ? (lanes[lane]?.color ?? 0) : nextColor++
    let width = lane + 1
    lanes.forEach((l, i) => {
      if (!l) return
      width = Math.max(width, i + 1)
      if (l.hash === hash) edges.push({ from: i, to: lane, color: l.color, half: 'top' })
      else {
        edges.push({ from: i, to: i, color: l.color, half: 'top' })
        edges.push({ from: i, to: i, color: l.color, half: 'bottom' })
      }
    })
    for (const i of waiting) lanes[i] = null
    lanes[lane] = null
    parents.forEach((parent, n) => {
      // O primeiro pai segue na mesma coluna; os outros usam a coluna que já os espera, se houver.
      const known = n === 0 ? -1 : lanes.findIndex((l) => l?.hash === parent)
      const to = n === 0 ? lane : known >= 0 ? known : free()
      if (known < 0) lanes[to] = { hash: parent, color: n === 0 ? color : nextColor++ }
      edges.push({ from: lane, to, color: lanes[to]?.color ?? color, half: 'bottom' })
      width = Math.max(width, to + 1)
    })
    while (lanes.length && lanes[lanes.length - 1] == null) lanes.pop()
    return { lane, color, edges, width }
  })
}

export interface RefBadge {
  kind: 'head' | 'branch' | 'remote' | 'tag'
  name: string
}

/** Selos das refs de um commit; a branch atual primeiro e sem o `origin/HEAD`. */
export function refBadges(refs: readonly string[]): RefBadge[] {
  const order = { head: 0, branch: 1, remote: 2, tag: 3 }
  return refs
    .flatMap<RefBadge>((raw) => {
      const head = raw.startsWith('HEAD -> ')
      const ref = head ? raw.slice(8) : raw.replace(/^tag: /, '')
      if (ref === 'HEAD') return [{ kind: 'head', name: 'HEAD' }]
      if (ref.startsWith('refs/heads/')) return [{ kind: head ? 'head' : 'branch', name: ref.slice(11) }]
      if (ref.startsWith('refs/tags/')) return [{ kind: 'tag', name: ref.slice(10) }]
      if (ref.startsWith('refs/remotes/')) return ref.endsWith('/HEAD') ? [] : [{ kind: 'remote', name: ref.slice(13) }]
      return []
    })
    .sort((a, b) => order[a.kind] - order[b.kind])
}

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
]

const relative = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })

/** "há 3 dias", "ontem", "agora". `date` e `now` em segundos. */
export function relativeDate(date: number, now = Date.now() / 1000): string {
  const diff = now - date
  for (const [unit, size] of STEPS) {
    if (diff >= size) return relative.format(-Math.floor(diff / size), unit)
  }
  return 'agora'
}
