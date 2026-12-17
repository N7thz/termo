import type { CSSProperties } from 'react'

type Rect = { x: number; y: number; w: number; h: number }

/** Posição do painel na tela dividida; `undefined` = a aba ocupa o cartão (sem divisão, ou com zoom). */
export function paneStyle(
  panes: ReadonlyMap<number, Rect> | undefined,
  zoomed: boolean,
  active: number | null,
  key: number,
): CSSProperties | undefined {
  if (!panes || (zoomed && key === active)) return undefined
  const r = panes.get(key)
  if (!r) return undefined
  return { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }
}
