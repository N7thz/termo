import { type ReactNode, useState } from 'react'
import type { Settings } from '../../shared/types'
import { ResizeEdge, useStoredWidth } from '../layout/ResizeEdge'

// Largura arrastável (padrão = o antigo w-56).
const SIDEBAR_DEFAULT = 224
const SIDEBAR_MIN = 180
const SIDEBAR_MAX = 420

/**
 * A moldura da lateral das abas. Como no Dia: ela ocupa a altura toda, e ela, a barra e o rodapé ficam direto
 * sobre a moldura; só o terminal tem cartão. Fica sempre montada e abre/fecha pela largura (o que sobra fechada,
 * 6px, é a margem esquerda), para a animação partir de onde estiver se o atalho for apertado no meio.
 */
export function SidebarFrame({ layout, children }: { layout: Settings['layout']; children: ReactNode }) {
  const [width, setWidth, commitWidth] = useStoredWidth('termo.sidebarWidth', SIDEBAR_DEFAULT, SIDEBAR_MIN)
  const [dragging, setDragging] = useState(false)
  return (
    <div
      className={`relative flex-none overflow-hidden ${dragging ? '' : '[transition:width_380ms_var(--spring-soft),opacity_200ms_ease-out] motion-reduce:[transition:opacity_150ms_ease]'} ${layout.sidebar ? (layout.sidebarCollapsed ? 'w-14' : '') : 'w-2.5 opacity-0'}`}
      style={layout.sidebar && !layout.sidebarCollapsed ? { width } : undefined}
      inert={!layout.sidebar}
    >
      {/* Arraste a borda direita para mudar a largura da lateral (só aberta; a minimizada é fixa). */}
      {layout.sidebar && !layout.sidebarCollapsed && (
        <ResizeEdge
          side="right"
          label="Largura da lateral"
          width={width}
          min={SIDEBAR_MIN}
          max={() => Math.min(SIDEBAR_MAX, window.innerWidth - 480)}
          fallback={SIDEBAR_DEFAULT}
          onWidth={setWidth}
          onCommit={commitWidth}
          onDragging={setDragging}
        />
      )}
      {/* Largura fixa por dentro: ao abrir/fechar, o wrapper anima e corta, sem espremer o conteúdo. */}
      <div className="h-full" style={layout.sidebarCollapsed ? undefined : { width }}>
        {children}
      </div>
    </div>
  )
}
