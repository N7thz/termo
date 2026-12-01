import type { IDecoration, IDisposable, IMarker, Terminal } from '@xterm/xterm'
import './bookmarks.css'

/**
 * O marcador seguinte (ou anterior) a partir da linha `from`, dando a volta no fim. `lines` em qualquer ordem;
 * `null` sem marcadores.
 */
export function stepBookmark(lines: readonly number[], from: number, dir: 'prev' | 'next'): number | null {
  if (lines.length === 0) return null
  const sorted = [...lines].sort((a, b) => a - b)
  if (dir === 'next') return sorted.find((l) => l > from) ?? sorted[0]
  for (let i = sorted.length - 1; i >= 0; i--) if (sorted[i] < from) return sorted[i]
  return sorted[sorted.length - 1]
}

interface Bookmark {
  marker: IMarker
  deco: IDecoration | undefined
}

/** Quantos marcadores por aba (o mais antigo sai). */
const MAX = 200

/**
 * Marcadores na saída, como a extensão Bookmarks do VS Code: marcar uma linha (fundo tingido, traço na borda
 * direita e marca na régua de rolagem) e pular entre as marcadas. A marca acompanha a linha enquanto ela está
 * no histórico e some com ela (ou com o `clear`).
 */
export class TerminalBookmarks implements IDisposable {
  private list: Bookmark[] = []
  /** Linha do buffer do último marcador visitado: o próximo/anterior parte dele. */
  private at: number | null = null

  constructor(
    private term: Terminal,
    /** Cor real (não variável CSS) para a régua: a régua do xterm pinta num canvas. */
    private color: () => string,
    private onChange?: (count: number) => void,
  ) {}

  private alive() {
    this.list = this.list.filter((b) => !b.marker.isDisposed && b.marker.line >= 0)
    return this.list
  }

  get count() {
    return this.alive().length
  }

  /** Marca a linha do buffer, ou desmarca se já estava marcada. Devolve se ficou marcada. */
  toggle(line: number): boolean {
    const buf = this.term.buffer.normal
    if (this.term.buffer.active.type === 'alternate') return false
    // Linha quebrada: a marca vai para o começo da linha lógica.
    let y = Math.max(0, Math.min(line, buf.length - 1))
    while (y > 0 && buf.getLine(y)?.isWrapped) y--
    const existing = this.alive().find((b) => b.marker.line === y)
    if (existing) {
      this.remove(existing)
      return false
    }
    const marker = this.term.registerMarker(y - (buf.baseY + buf.cursorY))
    if (!marker) return false
    const deco = this.term.registerDecoration({
      marker,
      x: 0,
      width: this.term.cols,
      layer: 'bottom',
      overviewRulerOptions: { color: this.color(), position: 'center' },
    })
    deco?.onRender((el) => {
      el.classList.add('termo-bookmark')
      el.style.pointerEvents = 'none'
    })
    const b: Bookmark = { marker, deco }
    marker.onDispose(() => {
      deco?.dispose()
      if (this.list.includes(b)) {
        this.list = this.list.filter((x) => x !== b)
        this.onChange?.(this.list.length)
      }
    })
    this.list.push(b)
    while (this.list.length > MAX) {
      const old = this.list.shift()
      if (old) this.remove(old)
    }
    this.onChange?.(this.list.length)
    return true
  }

  private remove(b: Bookmark) {
    this.list = this.list.filter((x) => x !== b)
    b.deco?.dispose()
    b.marker.dispose()
    this.onChange?.(this.list.length)
  }

  /** Rola até o marcador seguinte/anterior e o destaca. Falso sem marcadores. */
  go(dir: 'prev' | 'next'): boolean {
    const lines = this.alive().map((b) => b.marker.line)
    const buf = this.term.buffer.active
    // Sem visita anterior (ou ela já saiu da tela), parte do meio da tela.
    const view = buf.viewportY
    const from =
      this.at != null && this.at >= view && this.at < view + this.term.rows
        ? this.at
        : view + Math.floor(this.term.rows / 2)
    const target = stepBookmark(lines, from, dir)
    if (target == null) return false
    this.at = target
    this.term.scrollToLine(Math.max(0, target - Math.floor(this.term.rows / 3)))
    const b = this.list.find((x) => x.marker.line === target)
    if (b) this.flash(b.marker)
    return true
  }

  private flash(marker: IMarker) {
    const deco = this.term.registerDecoration({ marker, x: 0, width: this.term.cols, layer: 'top' })
    deco?.onRender((el) => {
      el.classList.add('termo-bookmark-flash')
      el.style.pointerEvents = 'none'
    })
    window.setTimeout(() => deco?.dispose(), 900)
  }

  clear() {
    for (const b of [...this.list]) {
      b.deco?.dispose()
      b.marker.dispose()
    }
    this.list = []
    this.at = null
    this.onChange?.(0)
  }

  dispose() {
    const list = this.list
    this.list = []
    for (const b of list) {
      b.deco?.dispose()
      b.marker.dispose()
    }
  }
}
