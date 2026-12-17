import { type Dispatch, useMemo } from 'react'
import { paneStyle } from './panes'
import { type Direction, layoutRects, neighbor } from './splitTree'
import { paneMates, splitOf, type TabsAction, type TabsState } from './tabs'

/** Tela dividida: os painéis da árvore da aba ativa (splitTree.ts) dividem o cartão; as outras abas ficam escondidas. */
export function usePanes(state: TabsState, dispatch: Dispatch<TabsAction>) {
  const split = splitOf(state, state.active)
  const rects = useMemo(() => (split ? layoutRects(split.root) : null), [split])
  // Zoom: a aba ativa ocupa o cartão; os outros painéis ficam escondidos, com o tamanho de antes (o pty não é redimensionado).
  const zoomed = split?.zoomed === true
  const styleOf = (key: number) => paneStyle(rects?.panes, zoomed, state.active, key)
  const hiddenByZoom = (key: number) => zoomed && key !== state.active && rects?.panes.has(key) === true
  /** A aba aparece na tela: a ativa, ou um painel da tela dividida que o zoom não esconde. */
  const isVisible = (key: number) => key === state.active || (styleOf(key) != null && !hiddenByZoom(key))
  /** Um dos outros painéis da tela dividida da aba (a lateral só precisa saber se há). */
  const partnerOf = (key: number) => paneMates(state, key)[0]
  /** Alt+setas: o foco vai para o painel vizinho naquela direção. */
  const focusPane = (dir: Direction) => {
    if (!split || zoomed || state.active == null) return
    const next = neighbor(split.root, state.active, dir)
    if (next != null) dispatch({ type: 'activate', key: next })
  }
  const zoomPane = () => {
    if (state.active != null) dispatch({ type: 'zoom', key: state.active })
  }
  return { split, rects, zoomed, styleOf, hiddenByZoom, isVisible, partnerOf, focusPane, zoomPane }
}
