/**
 * Painel de Sessões: um cartão por aba do Termo. Junta as abas (estado do Claude, sessão), o coord (tarefa e
 * plano), o git (arquivos sem commit) e a conversa de cada sessão (último pedido e resposta, arquivos que ela
 * editou). Só lógica pura; a página busca os dados e desenha.
 */
import type { FileStatus, ReviewStatus } from '../code-review/diff'
import type { CoordSession, PlanProgress } from './sessions'

/** O que a aba diz de si (vem do App). `num` é o número que o `termo tabs` mostra. */
export interface TabSummary {
  key: number
  num: number
  title: string
  kind: 'shell' | 'claude'
  cwd: string | null
  /** Estado do Claude pelos hooks (`idle`, `thinking`, `working`, `waiting`, `blocked`, `done`); `null` sem Claude. */
  agent: string | null
  /** Conversa do Claude Code da aba (id do coord); `null` sem Claude ou antes de ela começar. */
  sessionId: string | null
  /** Servidor rodando na aba (`No ar · :3000`), para a linha das abas sem Claude. */
  server: string | null
  /** Aba que abriu esta (`termo run/open/claude` de dentro dela), para a vista Árvore. */
  parent?: number | null
  /** Terminal da aba (o `TERMO_PTY`), para ligar os processos a ela. */
  ptyId?: number | null
  /** Aba do Gerente (o agente `sessoes`). */
  manager?: boolean
}

/** Resposta do `session_peek` (src-tauri/src/peek.rs). */
export interface SessionPeek {
  lastPrompt: string | null
  lastPromptAt: string | null
  lastReply: string | null
  lastReplyAt: string | null
  files: string[]
  name: string | null
  status: string | null
  /** Pedidos, entregas (última resposta do turno) e commits, do mais velho para o mais novo. */
  events?: PeekEvent[]
}

export interface PeekEvent {
  kind: 'prompt' | 'reply' | 'commit'
  at: string
  text: string
}

/** `ok`: feito; `no`: a sessão disse que não fez; `null`: não dá para saber. */
export type Check = 'ok' | 'no' | null

export interface Badge {
  value: Check
  /** De onde veio: a frase da resposta que decidiu, ou "marcado por você". */
  why: string | null
  /** A pessoa corrigiu o valor lido da resposta. */
  manual: boolean
}

export type CardStatus = 'working' | 'waiting' | 'done' | 'idle'

export interface SharedFile {
  /** Caminho para mostrar (relativo à raiz do repositório). */
  path: string
  /** Números das outras abas que também mexeram nele. */
  others: number[]
}

export interface Card {
  tab: TabSummary
  project: string
  task: string
  status: CardStatus
  /** Última atividade conhecida (ms), para o "ativa há X". */
  activeAt: number | null
  plan: PlanProgress | null
  ready: Check
  tests: Badge
  screen: Badge
  /** Arquivos que esta sessão editou e ainda estão sem commit; `null` quando o git não respondeu. */
  pending: string[] | null
  shared: SharedFile[]
  /** Motivos para subir em "Pede atenção", na ordem de importância. */
  attention: string[]
  peek: SessionPeek | null
}

/** Arquivo sem commit no mapa de arquivos. */
export interface MapFile {
  /** Relativo à raiz do repositório, com `/`. */
  path: string
  status: FileStatus
  added: number
  removed: number
  /** Números das abas cujas sessões editaram o arquivo. */
  tabs: number[]
}

export interface RepoMap {
  root: string
  name: string
  branch: string | null
  /** Em conflito primeiro (2+ abas), depois sem dono, depois o resto; cada parte por caminho. */
  files: MapFile[]
}

/** Selos de uma aba na lateral. */
export interface TabMarks {
  /** Arquivos que a sessão editou e estão sem commit; `null` quando não dá para saber. */
  pending: number | null
  /** Desses, quantos outra aba também alterou. */
  shared: number
  /** Pronta, mas a resposta diz que ninguém viu na tela. */
  unseen: boolean
}

export interface Board {
  attention: Card[]
  groups: { project: string; cards: Card[] }[]
  /** Abas sem Claude (shell, servidor), numa linha só. */
  plain: TabSummary[]
  /** Arquivos sem commit por repositório das abas. */
  repos: RepoMap[]
  /** Selos por aba (chave da aba), só das abas com Claude. */
  marks: Map<number, TabMarks>
  /** Para a barra inferior: arquivos em conflito (2+ abas) e sem commit, somando os repositórios. */
  totals: { conflicts: number; pending: number }
}

/** Correções feitas à mão nos selos, por sessão. */
export type Overrides = Record<string, { tests?: Check; screen?: Check }>

const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()

export function projectOf(cwd: string | null): string {
  if (!cwd) return '(sem pasta)'
  return cwd.split(/[\\/]/).filter(Boolean).at(-1) ?? cwd
}

/** Frase (até o ponto ou a quebra de linha) em volta de onde a expressão casou. */
function sentence(text: string, index: number): string {
  const before = text.slice(0, index)
  const start = Math.max(before.lastIndexOf('.') + 1, before.lastIndexOf('\n') + 1, 0)
  const rest = text.slice(index)
  const stop = rest.search(/[.\n]/)
  return text
    .slice(start, stop < 0 ? text.length : index + stop + 1)
    .replace(/[*`_]/g, '')
    .trim()
}

function find(text: string, no: RegExp[], ok: RegExp[]): { value: Check; why: string | null } {
  // "não" vem antes: "os testes passaram, mas não vi na tela" é não para a tela.
  for (const re of no) {
    const m = re.exec(text)
    if (m) return { value: 'no', why: sentence(text, m.index) }
  }
  for (const re of ok) {
    const m = re.exec(text)
    if (m) return { value: 'ok', why: sentence(text, m.index) }
  }
  return { value: null, why: null }
}

const TESTS_NO = [
  /n[ãa]o (?:rodei|executei|consegui rodar|corri)[^.\n]{0,30}\btestes?\b/i,
  // "0 falharam" não é falha.
  /\btestes?\b[^.\n]{0,30}?(?<!\b0 )\b(?:falh\w+|quebr\w+|n[ãa]o passa\w*|n[ãa]o (?:chegou a )?funcion\w*)/i,
  /\b(?!0\b)\d+ (?:testes? )?(?:falh\w+|fail(?:ed)?)\b/i,
  /sem testes\b/i,
]
const TESTS_OK = [
  /\b(?:testes?|check|typecheck|tsc|lint|cargo test|bun test)\b[^.\n]{0,50}\b(?:pass\w*|ok|verdes?|sem erros?)\b/i,
  // Com o número sozinho, só em inglês: "a aba 1 passou para..." não fala de testes.
  /\b\d+ (?:testes? pass(?:aram|ou|am|ed)?|pass(?:ed|ing))\b/i,
  /\b0 (?:falhas|fail)\b/i,
]
const SCREEN_NO = [
  /(?:n[ãa]o|ningu[ée]m) (?:vi|abri|conferi|olhei|testei|rodei|verifiquei|viu|abriu|conferiu|olhou|testou|rodou)[^.\n]{0,40}\b(?:tela|app|aplicativo|navegador|interface|visual)\b/i,
  /(?:sem|antes de) (?:ver|abrir|conferir)[^.\n]{0,20}\b(?:tela|app|navegador)\b/i,
  /n[ãa]o (?:foi|foram) (?:vist[oa]s?|conferid[oa]s?)[^.\n]{0,20}\b(?:tela|app|rodando)\b/i,
  /(?:nada|n[ãa]o) (?:foi|foram) testad[oa]s? com\b[^.\n]{0,30}\b(?:app|aplicativo|rodando|abert[oa])\b/i,
  /\bn[ãa]o dentro d[oa] (?:app|aplicativo)\b/i,
  /\b(?:falta|esperando|precisa(?:m)? de) (?:o )?test(?:e|ar)\b[^.\n]{0,25}(?:\bno navegador\b|\bno app\b|\bna m[ãa]o\b|bun run dev)/i,
  /confer[êe]ncia visual precisa/i,
]
const SCREEN_OK = [
  /\b(?:vi|conferi|abri|testei|olhei)\b[^.\n]{0,30}\b(?:na tela|no app|no navegador|rodando)\b/i,
  /\b(?:screenshot|captura de tela)\b/i,
]

/** Testes e "na tela" pelo que a última resposta da sessão diz. */
export function readChecks(reply: string | null): {
  tests: { value: Check; why: string | null }
  screen: { value: Check; why: string | null }
} {
  const text = reply ?? ''
  return { tests: find(text, TESTS_NO, TESTS_OK), screen: find(text, SCREEN_NO, SCREEN_OK) }
}

function badge(read: { value: Check; why: string | null }, manual: Check | undefined): Badge {
  if (manual !== undefined) return { value: manual, why: 'marcado por você', manual: true }
  return { value: read.value, why: read.why, manual: false }
}

export function statusOf(agent: string | null, peerStatus: string | null): CardStatus {
  if (agent === 'thinking' || agent === 'working') return 'working'
  if (agent === 'waiting' || agent === 'blocked') return 'waiting'
  if (agent === 'done') return 'done'
  if (peerStatus === 'busy') return 'working'
  if (peerStatus === 'waiting') return 'waiting'
  return 'idle'
}

const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : Number.NaN
  return Number.isFinite(t) ? t : null
}

/** Repositório que contém o arquivo (o de raiz mais longa), e o caminho relativo a ele. */
function repoOf(file: string, repos: readonly ReviewStatus[]): { repo: ReviewStatus; rel: string } | null {
  const f = norm(file)
  let best: { repo: ReviewStatus; rel: string } | null = null
  for (const repo of repos) {
    const root = norm(repo.root)
    if (f.startsWith(`${root}/`) && (!best || root.length > norm(best.repo.root).length)) {
      best = { repo, rel: f.slice(root.length + 1) }
    }
  }
  return best
}

/**
 * Monta o painel. `repos`: o `review_status` de cada pasta das abas (`null` onde o git falhou ou ainda não
 * respondeu); `coord`: as sessões do coord pelo id; `peeks`: a conversa de cada sessão pelo id.
 */
export function buildBoard(input: {
  tabs: readonly TabSummary[]
  repos: Readonly<Record<string, ReviewStatus | null | undefined>>
  coord: Readonly<Record<string, CoordSession>> | null
  peeks: Readonly<Record<string, SessionPeek>>
  overrides?: Overrides
}): Board {
  const { tabs, repos, coord, peeks, overrides = {} } = input
  const knownRepos = Object.values(repos).filter((r): r is ReviewStatus => r != null)
  const claude = tabs.filter((t) => t.sessionId != null)
  const plain = tabs.filter((t) => t.sessionId == null)

  // Arquivo sem commit (repositório + caminho) → abas cujas sessões o editaram.
  const pendingOf = new Map<number, { key: string; rel: string }[] | null>()
  const touchers = new Map<string, number[]>()
  for (const t of claude) {
    const peek = peeks[t.sessionId as string]
    const repoOk = t.cwd != null && repos[t.cwd] !== undefined
    if (!peek || !repoOk) {
      pendingOf.set(t.key, null)
      continue
    }
    const list: { key: string; rel: string }[] = []
    for (const file of peek.files) {
      const hit = repoOf(file, knownRepos)
      if (!hit) continue
      if (!hit.repo.files.some((f) => f.path.toLowerCase() === hit.rel)) continue
      const key = `${norm(hit.repo.root)}/${hit.rel}`
      list.push({ key, rel: hit.rel })
      touchers.set(key, [...(touchers.get(key) ?? []), t.num])
    }
    pendingOf.set(t.key, list)
  }

  const cards: Card[] = claude.map((t) => {
    const id = t.sessionId as string
    const peek = peeks[id] ?? null
    const c = coord?.[id]
    const plan = c?.progress ?? null
    const checks = readChecks(peek?.lastReply ?? null)
    const fix = overrides[id] ?? {}
    const tests = badge(checks.tests, fix.tests)
    const screen = badge(checks.screen, fix.screen)
    const status = statusOf(t.agent, peek?.status ?? null)
    const pendingList = pendingOf.get(t.key) ?? null
    const pending = pendingList ? pendingList.map((p) => p.rel) : null
    const shared = (pendingList ?? [])
      .map((p) => ({ path: p.rel, others: (touchers.get(p.key) ?? []).filter((n) => n !== t.num) }))
      .filter((s) => s.others.length > 0)
    const planDone = plan != null && plan.total > 0 && plan.done === plan.total
    const ready: Check =
      planDone || status === 'done' || (status === 'idle' && peek?.lastReply)
        ? 'ok'
        : status === 'working'
          ? 'no'
          : null
    const task = c?.plan?.titulo || c?.task || peek?.lastPrompt?.split('\n')[0] || ''

    const attention: string[] = []
    if (status === 'waiting') attention.push(t.agent === 'blocked' ? 'pede permissão' : 'esperando você')
    if (shared.length)
      attention.push(`${shared.length} ${shared.length === 1 ? 'arquivo' : 'arquivos'} em comum com outra aba`)
    if (ready === 'ok' && screen.value === 'no') attention.push('pronta, mas ninguém viu na tela')
    if (ready === 'ok' && tests.value === 'no') attention.push('pronta, com testes falhando ou sem rodar')
    if (ready === 'ok' && pending && pending.length > 0 && status !== 'working') {
      attention.push(`${pending.length} sem commit`)
    }

    return {
      tab: t,
      project: projectOf(t.cwd),
      task,
      status,
      activeAt: Math.max(c?.last ?? 0, time(peek?.lastReplyAt) ?? 0, time(peek?.lastPromptAt) ?? 0) || null,
      plan,
      ready,
      tests,
      screen,
      pending,
      shared,
      attention,
      peek,
    }
  })

  const order: Record<CardStatus, number> = { waiting: 0, working: 1, done: 2, idle: 3 }
  const sorted = [...cards].sort((a, b) => order[a.status] - order[b.status] || (b.activeAt ?? 0) - (a.activeAt ?? 0))
  const attention = sorted.filter((c) => c.attention.length > 0)
  const rest = sorted.filter((c) => c.attention.length === 0)
  const groups = new Map<string, Card[]>()
  for (const c of rest) groups.set(c.project, [...(groups.get(c.project) ?? []), c])

  const marks = new Map<number, TabMarks>()
  for (const c of cards) {
    marks.set(c.tab.key, {
      pending: c.pending ? c.pending.length : null,
      shared: c.shared.length,
      unseen: c.ready === 'ok' && c.screen.value === 'no',
    })
  }

  const repoMaps = fileMap(knownRepos, touchers)
  let conflicts = 0
  let pendingTotal = 0
  for (const r of repoMaps) {
    pendingTotal += r.files.length
    conflicts += r.files.filter((f) => f.tabs.length > 1).length
  }

  return {
    attention,
    groups: [...groups.entries()].map(([project, list]) => ({ project, cards: list })),
    plain,
    repos: repoMaps,
    marks,
    totals: { conflicts, pending: pendingTotal },
  }
}

/** Mapa de arquivos: cada repositório (uma vez só, mesmo com várias abas nele) e os arquivos sem commit. */
function fileMap(repos: readonly ReviewStatus[], touchers: ReadonlyMap<string, number[]>): RepoMap[] {
  const seen = new Set<string>()
  const out: RepoMap[] = []
  for (const repo of repos) {
    const root = norm(repo.root)
    if (seen.has(root)) continue
    seen.add(root)
    const rank = (f: MapFile) => (f.tabs.length > 1 ? 0 : f.tabs.length === 0 ? 1 : 2)
    const files = repo.files
      .map((f) => ({
        path: f.path,
        status: f.status,
        added: f.added,
        removed: f.removed,
        tabs: [...new Set(touchers.get(`${root}/${f.path.toLowerCase()}`) ?? [])].sort((a, b) => a - b),
      }))
      .sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path))
    out.push({ root: repo.root, name: projectOf(repo.root), branch: repo.branch, files })
  }
  return out.sort((a, b) => b.files.length - a.files.length || a.name.localeCompare(b.name))
}

/** Próximo valor ao clicar num selo: o lido da resposta → feito → não feito → volta ao lido. */
export function nextOverride(current: Badge): Check | undefined {
  if (!current.manual) return current.value === 'ok' ? 'no' : 'ok'
  if (current.value === 'ok') return 'no'
  return undefined
}
