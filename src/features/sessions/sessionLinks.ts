/**
 * Links de sessão: no terminal, "aba 6", o id curto de uma sessão (`4a8d6771`) e o nome de recado
 * (`open-finance-bank-e7`) viram links que levam à aba dela. O App mantém o diretório (sessões vivas + abas) e
 * ouve o evento de foco; o terminal só lê o diretório.
 */
import type { IDisposable, ILink, Terminal } from '@xterm/xterm'
import { isPrimaryClick, linkRange, logicalLine, touchesRow } from '../terminal/lineLinks'

/** Pedido de foco numa aba, ouvido pelo App (`detail.key`). */
export const FOCUS_TAB_EVENT = 'termo-focus-tab'

export interface SessionEntry {
  sessionId: string
  /** Nome de recado (`termo-48`), quando a sessão está viva. */
  name: string | null
  /** Aba do Termo que roda a sessão; `null` quando ela não tem aba aqui (outra janela, fechada). */
  key: number | null
}

export interface SessionDirectory {
  entries: readonly SessionEntry[]
  /** Abas abertas (para "aba N" só virar link quando a aba existe). */
  openTabs: ReadonlySet<number>
}

export interface SessionMatch {
  start: number
  end: number
  text: string
  /** Aba de destino; `null`: sessão conhecida sem aba aqui (link apagado, com explicação). */
  key: number | null
  /** Texto ao parar o mouse. */
  hint: string
}

let directory: SessionDirectory = { entries: [], openTabs: new Set() }

/** Troca o diretório (o App chama quando as abas ou as sessões vivas mudam). */
export function setSessionDirectory(next: SessionDirectory) {
  directory = next
}

export function sessionDirectory(): SessionDirectory {
  return directory
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Os links de sessão de uma linha de texto, sem sobreposição (o primeiro que começa ganha). */
export function findSessionLinks(text: string, dir: SessionDirectory): SessionMatch[] {
  const found: SessionMatch[] = []
  const tabHint = (key: number) => `Clique para ir para a aba ${key}`

  for (const m of text.matchAll(/\b[Aa]ba (\d{1,4})\b/g)) {
    const key = Number(m[1])
    if (dir.openTabs.has(key)) {
      found.push({ start: m.index, end: m.index + m[0].length, text: m[0], key, hint: tabHint(key) })
    }
  }

  const byShort = new Map(dir.entries.map((e) => [e.sessionId.slice(0, 8).toLowerCase(), e]))
  for (const m of text.matchAll(/\b[0-9a-f]{8}\b/gi)) {
    const e = byShort.get(m[0].toLowerCase())
    if (!e) continue
    const key = e.key != null && dir.openTabs.has(e.key) ? e.key : null
    const label = e.name ? `${e.name} (${m[0]})` : m[0]
    found.push({
      start: m.index,
      end: m.index + m[0].length,
      text: m[0],
      key,
      hint: key != null ? tabHint(key) : `A sessão ${label} não tem aba aberta neste Termo`,
    })
  }

  const named = dir.entries.filter((e): e is SessionEntry & { name: string } => !!e.name)
  if (named.length) {
    // Nomes mais longos primeiro: "termo-9d" não pode cortar "termo-9d2".
    const names = [...new Set(named.map((e) => e.name))].sort((a, b) => b.length - a.length)
    const re = new RegExp(`(?<![\\w-])(?:${names.map(escapeRe).join('|')})(?![\\w-])`, 'g')
    for (const m of text.matchAll(re)) {
      const e = named.find((x) => x.name === m[0])
      if (!e) continue
      const key = e.key != null && dir.openTabs.has(e.key) ? e.key : null
      found.push({
        start: m.index,
        end: m.index + m[0].length,
        text: m[0],
        key,
        hint: key != null ? tabHint(key) : `A sessão ${m[0]} não tem aba aberta neste Termo`,
      })
    }
  }

  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const out: SessionMatch[] = []
  for (const m of found) if (!out.length || m.start >= out[out.length - 1].end) out.push(m)
  return out
}

/**
 * Liga os links de sessão a um terminal. Registre antes do provedor de destaques: no mesmo lugar, o id de
 * sessão ganha do link de hash do git. Como os outros links do terminal, abre com um clique.
 */
export function registerSessionLinks(term: Terminal): IDisposable {
  const setHint = (text: string | null) => {
    if (term.element) term.element.title = text ?? ''
  }
  return term.registerLinkProvider({
    provideLinks: (y, cb) => {
      const line = logicalLine(term.buffer.active, y)
      if (!line.text) return cb(undefined)
      const links = findSessionLinks(line.text, directory)
        .map((m) => ({ m, range: linkRange(line, m.start, m.end) }))
        .filter(({ range }) => touchesRow(range, y))
        .map<ILink>(({ m, range }) => ({
          range,
          text: m.text,
          decorations: { underline: m.key != null, pointerCursor: m.key != null },
          hover: () => setHint(m.hint),
          leave: () => setHint(null),
          activate: (e: MouseEvent) => {
            if (m.key == null || !isPrimaryClick(e)) return
            window.dispatchEvent(new CustomEvent(FOCUS_TAB_EVENT, { detail: { key: m.key } }))
          },
        }))
      cb(links.length ? links : undefined)
    },
  })
}
