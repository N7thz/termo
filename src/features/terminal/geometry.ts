import type { Terminal } from '@xterm/xterm'
import type { SuggestionsPosition } from '../autocomplete/PathSuggestions'
import type { CellGeometry } from './QuickSelectOverlay'

/** Espaço mínimo acima do cursor para a lista abrir para cima. */
export const ROOM_ABOVE = 140

type Rect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

/** Onde fica a grade de células do xterm dentro do painel (para as camadas por cima dela). */
export function cellGeometry(term: Terminal, wrap: HTMLElement): CellGeometry | null {
  const screen = term.element?.querySelector<HTMLElement>('.xterm-screen')
  if (!screen || term.rows === 0 || term.cols === 0) return null
  const s = screen.getBoundingClientRect()
  const w = wrap.getBoundingClientRect()
  return { left: s.left - w.left, top: s.top - w.top, cellW: s.width / term.cols, cellH: s.height / term.rows }
}

/** Linha do buffer na altura `y` do painel; `null` fora da tela. */
export function bufferRowAt(y: number, g: Pick<CellGeometry, 'top' | 'cellH'>, rows: number, viewportY: number) {
  const r = Math.floor((y - g.top) / g.cellH)
  return r >= 0 && r < rows ? viewportY + r : null
}

/** Posição da lista de pastas: alinhada ao começo da linha digitada, abrindo para cima do cursor. */
export function suggestionsPosition(
  screen: Rect,
  area: Rect,
  cursor: { cols: number; rows: number; cursorY: number; inputColumn: number },
): SuggestionsPosition {
  const cellW = screen.width / cursor.cols
  const cellH = screen.height / cursor.rows
  const cursorTop = screen.top - area.top + cursor.cursorY * cellH
  const left = Math.max(4, Math.min(screen.left - area.left + cursor.inputColumn * cellW, area.width - 280))
  return cursorTop >= ROOM_ABOVE ? { left, bottom: area.height - cursorTop + 4 } : { left, top: cursorTop + cellH + 4 }
}
