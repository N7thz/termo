/**
 * Próxima versão pelos commits (Conventional Commits), usada pelo `bun run release --next`.
 *
 *   feat: ...                      sobe a minor
 *   fix: ...                       sobe o patch
 *   feat!: ... / BREAKING CHANGE   sobe a major
 *   docs:, chore:, test:, refactor: e o resto não geram versão
 */

export type Bump = 'major' | 'minor' | 'patch'

const RANK: Record<Bump, number> = { patch: 1, minor: 2, major: 3 }
// tipo, escopo opcional, "!" opcional e ":" — ex.: "feat(ui)!: ..."
const HEADER = /^(\w+)(?:\([^)]*\))?(!)?:\s/
const BREAKING = /^BREAKING[ -]CHANGE:/m

/** O quanto um commit (mensagem completa: título e corpo) pede para subir a versão. */
export function bumpOf(message: string): Bump | null {
  const header = message.trimStart().split(/\r?\n/, 1)[0] ?? ''
  const m = header.match(HEADER)
  if (m?.[2] || BREAKING.test(message)) return 'major'
  if (!m) return null
  const type = m[1]?.toLowerCase()
  if (type === 'feat') return 'minor'
  if (type === 'fix') return 'patch'
  return null
}

/** O maior salto pedido pelos commits, ou null se nenhum gera versão. */
export function bumpOfAll(messages: string[]): Bump | null {
  let best: Bump | null = null
  for (const msg of messages) {
    const b = bumpOf(msg)
    if (b && (!best || RANK[b] > RANK[best])) best = b
  }
  return best
}

/** Aplica o salto a uma versão X.Y.Z (aceita o "v" da tag; descarta sufixo de pré-release). */
export function applyBump(version: string, bump: Bump): string {
  const m = version.replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)/)
  if (!m) throw new Error(`versão inválida: ${version}`)
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (bump === 'major') return `${major + 1}.0.0`
  if (bump === 'minor') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

/** A próxima versão a partir da última, ou null se os commits não pedem versão nova. */
export function nextVersion(current: string, messages: string[]): string | null {
  const bump = bumpOfAll(messages)
  return bump ? applyBump(current, bump) : null
}
