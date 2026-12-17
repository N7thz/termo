import type { SessionEntry } from './sessionLinks'

export type PeerSession = { sessionId: string; name: string | null }

/** Sessão de cada aba com o nome de recado (para `termo focus <id|nome>` e os links). */
export function sessionEntriesOf(peers: PeerSession[], tabSessions: ReadonlyMap<number, string>): SessionEntry[] {
  const keyOf = new Map([...tabSessions].map(([key, sid]) => [sid, key]))
  const entries: SessionEntry[] = peers.map((x) => ({ ...x, key: keyOf.get(x.sessionId) ?? null }))
  // Aba com sessão que ainda não apareceu em ~/.claude/sessions: entra só pelo id.
  for (const [key, sid] of tabSessions) {
    if (!entries.some((e) => e.sessionId === sid)) entries.push({ sessionId: sid, name: null, key })
  }
  return entries
}
