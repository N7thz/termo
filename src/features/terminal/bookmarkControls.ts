import type { Terminal } from '@xterm/xterm'
import { TerminalBookmarks } from '../bookmarks/bookmarks'
import { bufferRowAt, cellGeometry } from './geometry'

export type BookmarkOp = 'toggle' | 'prev' | 'next' | 'clear'

/** Marcadores na saída: marcar a linha (sob o mouse, a seleção ou a última da saída) e pular entre eles. */
export function attachBookmarks(term: Terminal, wrap: HTMLElement) {
  // A régua pinta num canvas: precisa da cor de verdade, não da variável CSS.
  const bookmarks = new TerminalBookmarks(term, () => {
    const accent = getComputedStyle(wrap).getPropertyValue('--accent').trim()
    return accent || (term.options.theme?.blue as string) || '#888888'
  })
  /** Linha do buffer sob o mouse (o último lugar em que ele passou ou clicou com o botão direito). */
  let mouseRow: number | null = null
  const rowAt = (clientY: number) => {
    const g = cellGeometry(term, wrap)
    if (!g) return null
    return bufferRowAt(clientY - wrap.getBoundingClientRect().top, g, term.rows, term.buffer.active.viewportY)
  }
  const onMouse = (e: MouseEvent) => {
    mouseRow = rowAt(e.clientY)
  }
  const onMouseLeave = () => {
    mouseRow = null
  }
  wrap.addEventListener('mousemove', onMouse)
  wrap.addEventListener('contextmenu', onMouse, true)
  wrap.addEventListener('mouseleave', onMouseLeave)

  return {
    run: (op: BookmarkOp) => {
      if (op === 'prev' || op === 'next') return void bookmarks.go(op)
      if (op === 'clear') return bookmarks.clear()
      const buf = term.buffer.active
      // A seleção, senão a linha sob o mouse, senão a última linha da saída (acima do prompt).
      const line = term.getSelectionPosition()?.start.y ?? mouseRow ?? Math.max(0, buf.baseY + buf.cursorY - 1)
      bookmarks.toggle(line)
    },
    count: () => bookmarks.count,
    dispose: () => {
      bookmarks.dispose()
      wrap.removeEventListener('mousemove', onMouse)
      wrap.removeEventListener('contextmenu', onMouse, true)
      wrap.removeEventListener('mouseleave', onMouseLeave)
    },
  }
}
