import type { Terminal } from '@xterm/xterm'
import { type MutableRefObject, useRef, useState } from 'react'
import type { SessionKind, Settings } from '../../shared/types'
import type { CommandBlocks, StickyBlock } from '../blocks/commandBlocks'
import { cellGeometry } from './geometry'
import { isClaudePrompt, promptOrigin, stepPrompt } from './promptNav'
import type { StickyPlace } from './StickyCommand'

interface AttachOptions {
  term: Terminal
  wrap: HTMLElement
  blocks: CommandBlocks
  settingsRef: MutableRefObject<Settings>
  kindRef: MutableRefObject<SessionKind>
  claudeRef: MutableRefObject<boolean>
}

/** O que depende da rolagem: o cabeçalho fixo do comando e os saltos entre prompts. */
export function useScrollLayers() {
  /** Cabeçalho fixo: o comando cuja saída ocupa o topo da tela, e onde desenhá-lo. */
  const [sticky, setSticky] = useState<{ block: StickyBlock; place: StickyPlace } | null>(null)
  const updateStickyRef = useRef<() => void>(() => {})
  /** Saída rolada para cima (fora do buffer alternativo): mostra os botões de prompt e "ir ao fim". */
  const [scrolledUp, setScrolledUp] = useState(false)
  const stepPromptRef = useRef<(dir: 'prev' | 'next') => void>(() => {})

  const attach = ({ term, wrap, blocks, settingsRef, kindRef, claudeRef }: AttachOptions) => {
    // Cabeçalho fixo do comando: recalculado uma vez por quadro ao rolar, escrever ou redimensionar.
    let stickyFrame = 0
    updateStickyRef.current = () => {
      if (stickyFrame) return
      stickyFrame = requestAnimationFrame(() => {
        stickyFrame = 0
        const buf = term.buffer.active
        const block =
          settingsRef.current.stickyCommand && kindRef.current === 'shell' && buf.type !== 'alternate'
            ? blocks.stickyAt(buf.viewportY)
            : null
        const g = block ? cellGeometry(term, wrap) : null
        const next =
          block && g ? { block, place: { left: g.left, top: g.top, width: term.cols * g.cellW, cellH: g.cellH } } : null
        setSticky((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
      })
    }
    term.onScroll(() => updateStickyRef.current())
    term.onScroll(() => {
      const buf = term.buffer.active
      setScrolledUp(buf.type !== 'alternate' && buf.viewportY < buf.baseY)
    })
    // Prompts: os blocos do shell; com o Claude Code rodando, as linhas `> texto` do que foi enviado.
    let promptAt: number | null = null
    stepPromptRef.current = (dir) => {
      const buf = term.buffer.active
      const lines = claudeRef.current ? [] : blocks.promptLines()
      if (claudeRef.current) {
        for (let y = 0; y < buf.length; y++) {
          const line = buf.getLine(y)
          if (line && !line.isWrapped && isClaudePrompt(line.translateToString(true))) lines.push(y)
        }
      }
      const { viewportY, baseY, length } = buf
      promptAt = stepPrompt(lines, promptOrigin(promptAt, { viewportY, baseY, length, rows: term.rows }), dir)
      if (promptAt == null) {
        if (dir === 'next') term.scrollToBottom()
      } else term.scrollToLine(Math.max(0, promptAt - Math.floor(term.rows / 3)))
      term.focus()
    }
    term.onWriteParsed(() => updateStickyRef.current())
    term.onResize(() => updateStickyRef.current())
    return () => cancelAnimationFrame(stickyFrame)
  }

  return { sticky, scrolledUp, updateStickyRef, stepPromptRef, attach }
}
