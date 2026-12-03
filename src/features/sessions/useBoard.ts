/**
 * Dados do painel de Sessões que a lateral e a barra inferior também usam: a conversa de cada sessão das
 * abas (`session_peek`), o git das pastas (`review_status`) e as sessões do coord. Roda sempre; com a página
 * Sessões aberta (`fast`) lê mais vezes.
 */
import { useEffect, useMemo, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { useDocumentVisible } from '../../lib/useDocumentVisible'
import type { ReviewStatus } from '../code-review/diff'
import { type Board, buildBoard, type Check, type Overrides, type SessionPeek, type TabSummary } from './board'
import type { CoordSession, StateResponse } from './sessions'

const OVERRIDES_KEY = 'termo.sessions.overrides'
/** Leitura das conversas, do git e do coord: rápida com a página aberta, folgada com ela fechada. */
const PEEK_MS = { fast: 4000, slow: 10000 }
const GIT_MS = { fast: 8000, slow: 15000 }
const COORD_MS = { fast: 4000, slow: 10000 }

function readOverrides(): Overrides {
  try {
    return JSON.parse(localStorage.getItem(OVERRIDES_KEY) ?? '{}') as Overrides
  } catch {
    return {}
  }
}

function saveOverrides(o: Overrides) {
  try {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(o))
  } catch {}
}

/** Repete `load` a cada `ms` e para quando a chave muda, o componente sai ou a janela fica oculta. */
function usePoll(load: (alive: () => boolean) => void, ms: number, key: string, enabled: boolean) {
  const visible = useDocumentVisible()
  // biome-ignore lint/correctness/useExhaustiveDependencies: a chave em texto evita reler a cada render
  useEffect(() => {
    if (!enabled || !visible) return
    let alive = true
    const run = () => load(() => alive)
    run()
    const t = window.setInterval(run, ms)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [ms, key, enabled, visible])
}

const same = <T>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b)

export interface BoardData {
  board: Board
  peeks: Readonly<Record<string, SessionPeek>>
  /** Corrige à mão o selo de testes ou de tela de uma sessão (`undefined` volta ao lido da resposta). */
  setOverride: (sessionId: string, which: 'tests' | 'screen', value: Check | undefined) => void
}

export function useBoard(tabs: readonly TabSummary[], fast: boolean): BoardData {
  const [peeks, setPeeks] = useState<Record<string, SessionPeek>>({})
  const [repos, setRepos] = useState<Record<string, ReviewStatus | null>>({})
  const [coord, setCoord] = useState<Record<string, CoordSession> | null>(null)
  const [overrides, setOverrides] = useState<Overrides>(readOverrides)
  const speed = fast ? 'fast' : 'slow'

  const sessions = useMemo(
    () =>
      tabs
        .filter((t) => t.sessionId)
        .map((t) => [t.sessionId as string, t.cwd] as const)
        .sort(),
    [tabs],
  )
  const cwds = useMemo(() => [...new Set(tabs.map((t) => t.cwd).filter((c): c is string => !!c))].sort(), [tabs])

  usePoll(
    (alive) =>
      void Promise.all(
        sessions.map(([id, cwd]) =>
          ipc.sessionPeek(id, cwd).then(
            (p) => [id, p] as const,
            () => [id, null] as const,
          ),
        ),
      ).then((list) => {
        if (!alive()) return
        const next: Record<string, SessionPeek> = {}
        for (const [id, p] of list) if (p) next[id] = p
        setPeeks((cur) => (same(cur, next) ? cur : next))
      }),
    PEEK_MS[speed],
    JSON.stringify(sessions),
    sessions.length > 0,
  )

  usePoll(
    (alive) =>
      void Promise.all(
        cwds.map((cwd) =>
          ipc.reviewStatus(cwd).then(
            (r) => [cwd, r ?? null, true] as const,
            () => [cwd, null, false] as const,
          ),
        ),
      ).then((list) => {
        if (!alive()) return
        // O git que falhou fica de fora (desconhecido); fora de repositório entra como `null`.
        const next: Record<string, ReviewStatus | null> = {}
        for (const [cwd, r, ok] of list) if (ok) next[cwd] = r
        setRepos((cur) => (same(cur, next) ? cur : next))
      }),
    GIT_MS[speed],
    cwds.join('\n'),
    cwds.length > 0,
  )

  usePoll(
    (alive) =>
      void ipc.coordState().then(
        (st) => {
          if (!alive()) return
          const next = (st as StateResponse | null)?.sessions ?? null
          setCoord((cur) => (same(cur, next) ? cur : next))
        },
        () => {},
      ),
    COORD_MS[speed],
    '',
    sessions.length > 0,
  )

  const board = useMemo(
    () => buildBoard({ tabs, repos, coord, peeks, overrides }),
    [tabs, repos, coord, peeks, overrides],
  )

  const setOverride = (sessionId: string, which: 'tests' | 'screen', value: Check | undefined) =>
    setOverrides((cur) => {
      const entry = { ...cur[sessionId] }
      if (value === undefined) delete entry[which]
      else entry[which] = value
      const next = { ...cur, [sessionId]: entry }
      if (Object.keys(entry).length === 0) delete next[sessionId]
      saveOverrides(next)
      return next
    })

  return { board, peeks, setOverride }
}
