/**
 * Base dos provedores de links próprios (arquivos, hashes, sessões): o texto da linha lógica e a célula de cada
 * caractere. Ler só a linha física com `translateToString` errava em dois casos: um link que quebra para a linha de
 * baixo não era achado, e um caractere largo (emoji, CJK) antes dele deslocava o sublinhado.
 */
import type { IBuffer, IBufferRange, IDisposable, Terminal } from '@xterm/xterm'

/** Quantas linhas físicas, para cada lado, entram numa linha lógica (uma linha gigante não vira uma string gigante). */
const MAX_WRAPPED = 8

export interface LogicalLine {
  text: string
  /** Célula (1-based, como no ILink) de cada unidade de `text`; `w` é a largura do caractere. */
  cells: { x: number; y: number; w: number }[]
}

/** A linha lógica (com as continuações quebradas) que contém a linha `y` (1-based, como o `provideLinks`). */
export function logicalLine(buf: IBuffer, y: number): LogicalLine {
  let first = y - 1
  while (first > 0 && first > y - 1 - MAX_WRAPPED && buf.getLine(first)?.isWrapped) first--
  let last = y - 1
  while (last < y - 1 + MAX_WRAPPED && buf.getLine(last + 1)?.isWrapped) last++
  let text = ''
  const cells: LogicalLine['cells'] = []
  const cell = buf.getNullCell()
  for (let row = first; row <= last; row++) {
    const line = buf.getLine(row)
    if (!line) break
    for (let x = 0; x < line.length; x++) {
      line.getCell(x, cell)
      const w = cell.getWidth()
      // Segunda metade de um caractere largo: já entrou com a primeira.
      if (w === 0) continue
      const chars = cell.getChars() || ' '
      text += chars
      for (let i = 0; i < chars.length; i++) cells.push({ x: x + 1, y: row + 1, w })
    }
  }
  const trimmed = text.trimEnd()
  cells.length = trimmed.length
  return { text: trimmed, cells }
}

/** O range do ILink para o trecho `[start, end)` de `line.text`. */
export function linkRange(line: LogicalLine, start: number, end: number): IBufferRange {
  const a = line.cells[start]
  const b = line.cells[end - 1]
  return { start: { x: a.x, y: a.y }, end: { x: b.x + b.w - 1, y: b.y } }
}

/**
 * O range passa pela linha `y`? O xterm junta os links de todos os provedores por linha e, ao tirar os que se
 * sobrepõem, trata um link de outra linha como se estivesse nesta: devolva só os que passam por ela.
 */
export const touchesRow = (r: IBufferRange, y: number) => r.start.y <= y && r.end.y >= y

interface LinkifierInternals {
  _activeLine: number
  _lastMouseEvent?: MouseEvent
  _lastBufferCell?: unknown
  _isMouseOut: boolean
  _handleMouseMove(e: MouseEvent): void
}

/**
 * O xterm guarda os links da linha sob o mouse e só pergunta de novo quando o mouse muda de linha. Se o texto
 * dela muda por baixo (o Claude Code redesenha a tela o tempo todo), ficam os links velhos: o novo não sublinha,
 * o sublinhado cai no lugar errado e o clique não faz nada. Aqui, quando o texto muda, ele pergunta de novo.
 * shortcut: usa campos privados do Linkifier do xterm 6; se sumirem numa versão nova, volta o comportamento antigo.
 */
export function refreshLinksOnChange(term: Terminal): IDisposable {
  const l = (term as unknown as { _core?: { linkifier?: LinkifierInternals } })._core?.linkifier
  if (!l || typeof l._handleMouseMove !== 'function') return { dispose: () => undefined }
  let seen = { y: -1, text: '' }
  return term.onRender(() => {
    if (l._isMouseOut || !l._lastMouseEvent || l._activeLine < 1) return
    const y = l._activeLine
    const text = term.buffer.active.getLine(y - 1)?.translateToString(true) ?? ''
    const changed = y === seen.y && text !== seen.text
    seen = { y, text }
    if (!changed) return
    l._activeLine = -1
    l._lastBufferCell = undefined
    l._handleMouseMove(l._lastMouseEvent)
  })
}

/**
 * Clique com o botão esquerdo. O xterm ativa o link no mouseup de qualquer botão: sem isto, soltar o botão direito
 * em cima de um link (para abrir o menu de contexto) já abria o link.
 */
export const isPrimaryClick = (e?: MouseEvent) => !e || e.button === 0

/** Linhas lógicas que uma URL quebrada pode atravessar. */
const MAX_HARD_ROWS = 8
/** Folga à direita: o Claude Code quebra o texto um pouco antes da última coluna. */
const RIGHT_SLACK = 4
const URL_RE = /https?:\/\/[^\s"'<>`]+/g
const URL_CHARS = /^[^\s"'<>`]+$/
const TRAILING_PUNCT = /[.,;:!?]+$/
const URL_PUNCT = /[/.?=&#%\-_~:]/

export interface WrappedUrl {
  url: string
  /** Um range por linha física: só o pedaço daquela linha fica sublinhado. */
  ranges: IBufferRange[]
}

/**
 * URLs que o programa quebrou com uma quebra de linha de verdade (o Claude Code quebra uma URL mais longa que a
 * largura). Para o terminal são linhas separadas, e o WebLinksAddon só vê os pedaços. Duas linhas se juntam quando
 * a de cima termina na borda direita e a de baixo começa (depois do recuo) com um trecho que pode ser de URL. Só
 * conta a URL mais longa que a largura disponível: uma que coubesse não teria sido quebrada, então "...com/a" no
 * fim de uma linha seguido de "Então" na próxima não vira uma URL só.
 */
export function hardWrappedUrls(buf: IBuffer, y: number, cols: number): WrappedUrl[] {
  const lineAt = (row: number) => (row >= 1 ? logicalLine(buf, row) : null)
  const firstRow = (l: LogicalLine) => l.cells[0]?.y ?? 0
  const lastCell = (l: LogicalLine) => l.cells[l.cells.length - 1]
  const indent = (l: LogicalLine) => l.text.length - l.text.trimStart().length
  // A quebra enche cada linha até a mesma coluna (`edge`): uma linha que termina antes não foi quebrada.
  const joins = (up: LogicalLine | null, down: LogicalLine | null, edge?: number): down is LogicalLine => {
    if (!up?.text || !down?.text.trim() || !/\S$/.test(up.text)) return false
    const x = lastCell(up).x
    if (edge === undefined ? x < cols - RIGHT_SLACK : x !== edge) return false
    // O pedaço de baixo tem cara de URL (algum `/`, `.`, `=`...) ou está sozinho na linha: "Então foi" não é.
    const rest = down.text.trimStart()
    const token = rest.split(/\s/)[0]
    return URL_CHARS.test(token) && (URL_PUNCT.test(token) || token.length === rest.length)
  }

  const here = lineAt(y)
  if (!here?.text) return []
  let start = here
  let edge: number | undefined
  for (let i = 0; i < MAX_HARD_ROWS; i++) {
    const up = lineAt(firstRow(start) - 1)
    if (!up || !joins(up, start, edge)) break
    edge = lastCell(up).x
    start = up
  }
  const parts = [start]
  edge = lastCell(start).x
  for (let cur = start; parts.length < MAX_HARD_ROWS; ) {
    const down = lineAt(lastCell(cur).y + 1)
    if (!joins(cur, down, parts.length > 1 ? edge : undefined)) break
    parts.push(down)
    cur = down
  }
  if (parts.length < 2) return []

  let text = ''
  const cells: LogicalLine['cells'] = []
  /** Onde cada linha de baixo começa em `text`, e a largura que a quebra usou. */
  const seams: { at: number; width: number }[] = []
  parts.forEach((p, i) => {
    const skip = i ? indent(p) : 0
    if (i) seams.push({ at: text.length, width: lastCell(parts[i - 1]).x - p.cells[skip].x + 1 })
    text += p.text.slice(skip)
    cells.push(...p.cells.slice(skip))
  })

  const out: WrappedUrl[] = []
  for (const m of text.matchAll(URL_RE)) {
    const url = m[0].replace(TRAILING_PUNCT, '')
    const from = m.index
    const to = from + url.length
    const seam = seams.find((s) => s.at > from && s.at < to)
    if (!seam || url.length <= seam.width) continue
    const ranges: IBufferRange[] = []
    let segStart = from
    for (let i = from + 1; i <= to; i++) {
      if (i === to || cells[i].y !== cells[segStart].y || seams.some((s) => s.at === i)) {
        ranges.push(linkRange({ text, cells }, segStart, i))
        segStart = i
      }
    }
    out.push({ url, ranges })
  }
  return out
}

/** Liga as URLs quebradas a um terminal. Registre antes do WebLinksAddon, para a URL inteira ganhar dos pedaços. */
export function registerWrappedUrlLinks(term: Terminal, open: (url: string, event: MouseEvent) => void): IDisposable {
  return term.registerLinkProvider({
    provideLinks: (y, cb) => {
      const links = hardWrappedUrls(term.buffer.active, y, term.cols).flatMap((w) =>
        w.ranges
          .filter((range) => touchesRow(range, y))
          .map((range) => ({ range, text: w.url, activate: (e: MouseEvent) => isPrimaryClick(e) && open(w.url, e) })),
      )
      cb(links.length ? links : undefined)
    },
  })
}
