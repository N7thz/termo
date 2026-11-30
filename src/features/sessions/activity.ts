/**
 * Linha do tempo do painel de Sessões: uma faixa por aba com Claude, com os pedidos, as entregas e os commits
 * das últimas horas (lidos da conversa pelo `session_peek`). Só lógica pura.
 */
import type { PeekEvent, SessionPeek, TabSummary } from './board'

export interface LaneEvent {
  kind: PeekEvent['kind']
  at: number
  text: string
  /** Posição na faixa, de 0 (começo da janela) a 1 (agora). */
  x: number
}

export interface Lane {
  tab: TabSummary
  events: LaneEvent[]
  /** A conversa ainda não foi lida (sem `peek`): a faixa diz "lendo", não "nada". */
  loading: boolean
}

/** Janelas que a pessoa escolhe, em horas. */
export const WINDOWS = [2, 4, 8] as const
export type WindowHours = (typeof WINDOWS)[number]

const HOUR = 3_600_000

/** Faixas das abas com Claude, na ordem das abas, só com o que caiu na janela. */
export function lanes(
  tabs: readonly TabSummary[],
  peeks: Readonly<Record<string, SessionPeek>>,
  now: number,
  hours: number,
): Lane[] {
  const from = now - hours * HOUR
  return tabs
    .filter((t) => t.sessionId != null)
    .sort((a, b) => a.num - b.num)
    .map((tab) => {
      const peek = peeks[tab.sessionId as string]
      const events: LaneEvent[] = []
      for (const e of peek?.events ?? []) {
        const at = Date.parse(e.at)
        if (!Number.isFinite(at) || at < from || at > now + 60_000) continue
        events.push({ kind: e.kind, at, text: e.text, x: Math.min(1, (at - from) / (now - from)) })
      }
      return { tab, events, loading: peek == null }
    })
}

/** Marcas de hora cheia (ou de meia hora, na janela de 2 h) dentro da janela, com a posição de 0 a 1. */
export function ticks(now: number, hours: number): { at: number; x: number; label: string }[] {
  const from = now - hours * HOUR
  const out: { at: number; x: number; label: string }[] = []
  // Anda de meia em meia hora no relógio local e fica com as marcas do passo da janela.
  const d = new Date(from)
  d.setMinutes(0, 0, 0)
  for (let at = d.getTime(); at <= now; at += HOUR / 2) {
    if (at <= from) continue
    const t = new Date(at)
    const keep = hours <= 2 || (t.getMinutes() === 0 && (hours <= 4 || t.getHours() % 2 === 0))
    if (!keep) continue
    out.push({
      at,
      x: (at - from) / (now - from),
      label: t.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    })
  }
  return out
}

/** Quantos de cada tipo, para o resumo ao lado da faixa. */
export function laneCounts(events: readonly LaneEvent[]): Record<PeekEvent['kind'], number> {
  const out = { prompt: 0, reply: 0, commit: 0 }
  for (const e of events) out[e.kind]++
  return out
}
