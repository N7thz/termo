import type { Terminal } from '@xterm/xterm'
import type { MutableRefObject } from 'react'
import { ipc } from '../../lib/ipc'
import { CopyModeOverlay } from './CopyModeOverlay'
import { copiedNote, copiedSelectionNote } from './notes'
import { QuickSelectOverlay } from './QuickSelectOverlay'
import { ScrollNav } from './ScrollNav'
import { StickyCommand } from './StickyCommand'
import type { useQuickLayers } from './useQuickLayers'
import type { useScrollLayers } from './useScrollLayers'

interface Props {
  termRef: MutableRefObject<Terminal | null>
  altBuffer: boolean
  scroll: ReturnType<typeof useScrollLayers>
  quickLayers: ReturnType<typeof useQuickLayers>
  fontFamily: string
  fontSize: number
  /** Devolve o foco à caixa de entrada (se aberta) ou ao xterm. */
  onRefocus: () => void
  /** Ctrl+Enter na seleção rápida: o alvo entra na linha. */
  onInsert: (text: string) => void
}

/** As camadas por cima da grade: botões de prompt, cabeçalho fixo, modo de cópia, seleção rápida e o aviso. */
export function TerminalLayers(p: Props) {
  const { sticky, scrolledUp, stepPromptRef } = p.scroll
  const { quick, setQuick, quickNote, setQuickNote, copyMode, setCopyMode } = p.quickLayers
  const term = p.termRef.current
  const closeQuick = () => {
    setQuick(null)
    requestAnimationFrame(p.onRefocus)
  }
  const copy = (text: string, note: string) =>
    void ipc.writeClipboard(text).then(
      () => setQuickNote(note),
      () => setQuickNote('Não deu para copiar'),
    )

  return (
    <>
      {!p.altBuffer && !quick && !copyMode && (
        <ScrollNav
          scrolledUp={scrolledUp}
          onPrompt={(dir) => stepPromptRef.current(dir)}
          onBottom={() => {
            p.termRef.current?.scrollToBottom()
            p.termRef.current?.focus()
          }}
        />
      )}
      {sticky && !quick && !copyMode && (
        <StickyCommand
          block={sticky.block}
          place={sticky.place}
          fontFamily={p.fontFamily}
          fontSize={p.fontSize}
          onJump={() => {
            const term = p.termRef.current
            if (!term) return
            term.scrollToLine(Math.max(0, sticky.block.promptLine))
            term.focus()
          }}
        />
      )}
      {copyMode && term && (
        <CopyModeOverlay
          term={term}
          geometry={copyMode}
          onDone={(text) => {
            setCopyMode(null)
            if (text) copy(text, copiedSelectionNote(text))
            requestAnimationFrame(p.onRefocus)
          }}
        />
      )}
      {quick && (
        <QuickSelectOverlay
          targets={quick.targets}
          geometry={quick.geometry}
          onClose={closeQuick}
          onPick={(target, insert) => {
            closeQuick()
            if (insert) p.onInsert(target.text)
            else copy(target.text, copiedNote(target.text))
          }}
        />
      )}
      {quickNote && (
        <div
          role="status"
          className="pointer-events-none absolute top-3 left-1/2 z-20 max-w-[80%] -translate-x-1/2 animate-pop-in truncate rounded-md border border-hairline bg-surface px-2.5 py-1 font-mono text-[12px] text-text shadow-tip motion-reduce:animate-none"
        >
          {quickNote}
        </div>
      )}
    </>
  )
}
