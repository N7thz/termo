import type { Terminal } from '@xterm/xterm'
import type { MutableRefObject } from 'react'
import type { PathSuggestion, SessionKind } from '../../shared/types'
import { blockKeyAction } from '../blocks/blockNav'
import type { CommandBlocks } from '../blocks/commandBlocks'
import { isAppShortcut } from '../tabs/shortcuts'
import type { Pty } from './ptySession'

export interface KeyContext {
  term: Pick<Terminal, 'hasSelection' | 'buffer'>
  pty: Pick<Pty, 'exited' | 'send'>
  blocks: Pick<CommandBlocks, 'hasSelection' | 'perform' | 'clearSelection'>
  kindRef: MutableRefObject<SessionKind>
  claudeRef: MutableRefObject<boolean>
  /** Imagens coladas ainda sendo salvas: o Enter do Claude espera. */
  pastingRef: MutableRefObject<number>
  historyReadyRef: MutableRefObject<boolean>
  suggestionsRef: MutableRefObject<PathSuggestion[]>
  openHistory: () => void
  openSearch: () => void
  pick: (item: PathSuggestion) => void
  dismiss: () => void
  focusSuggestions: () => void
  copy: () => void
  paste: () => void
}

/**
 * Teclas do xterm que o Termo trata antes do shell (copiar/colar pela área de transferência do sistema, via
 * Rust). Devolve `false` quando a tecla não deve ir ao shell; atalhos do app também não vão.
 */
export function handleTerminalKey(e: KeyboardEvent, c: KeyContext): boolean {
  if (e.type !== 'keydown') return true
  if (isAppShortcut(e)) return false
  // Ctrl+R: busca no histórico do Termo (com a opção desligada, ou fora do prompt, vai para o shell).
  if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'r' && c.historyReadyRef.current) {
    e.preventDefault()
    c.openHistory()
    return false
  }
  // Blocos: Ctrl+↑/↓ seleciona, e com um bloco selecionado Ctrl+C, Ctrl+Shift+C, Enter, / e Esc agem nele.
  // kindRef: a aba aberta como Claude vira shell quando o Claude não está instalado.
  // Com o Claude rodando num shell, as teclas são dele.
  if (c.kindRef.current === 'shell' && !c.claudeRef.current && !c.term.buffer.active.type.startsWith('alt')) {
    const action = blockKeyAction(e, c.blocks.hasSelection(), c.term.hasSelection())
    if (action) {
      e.preventDefault()
      c.blocks.perform(action)
      return false
    }
    // Qualquer outra tecla de texto sai do modo de seleção e segue para o shell.
    if (c.blocks.hasSelection() && e.key.length === 1 && !e.ctrlKey && !e.altKey) c.blocks.clearSelection()
  }
  // Ctrl+Shift+F: busca na saída.
  if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    c.openSearch()
    return false
  }
  const items = c.suggestionsRef.current
  if (items.length > 0) {
    // Alt+1..9 executa a sugestão; Esc só fecha a lista.
    if (e.altKey && !e.ctrlKey && /^[1-9]$/.test(e.key)) {
      const item = items[Number(e.key) - 1]
      if (item) {
        e.preventDefault()
        c.pick(item)
        return false
      }
    }
    // Alt+↑/↓ leva o foco para a lista (setas navegam, Enter executa, Esc volta).
    if (e.altKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      c.focusSuggestions()
      return false
    }
    if (e.key === 'Escape') {
      c.dismiss()
      return false
    }
  }
  // Shift+Enter no Claude quebra a linha (Esc+Enter, o mesmo que o `/terminal-setup` configura); sem isso o
  // xterm manda só o Enter e a mensagem vai embora.
  if (c.claudeRef.current && e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault()
    if (!c.pty.exited) c.pty.send('\x1b\r')
    return false
  }
  // Enter no Claude com imagem colada ainda sendo salva: a mensagem iria sem ela. A faixa mostra "Colando imagem…".
  if (c.claudeRef.current && e.key === 'Enter' && c.pastingRef.current > 0) {
    e.preventDefault()
    return false
  }
  const ctrl = e.ctrlKey && !e.altKey
  const key = e.key.toLowerCase()
  if (ctrl && key === 'c' && (e.shiftKey || c.term.hasSelection())) {
    c.copy()
    return false
  }
  if (ctrl && key === 'v') {
    e.preventDefault()
    c.paste()
    return false
  }
  return true
}

/**
 * Atalhos capturados no painel, antes do xterm e da caixa de entrada: marcadores (Ctrl+Alt+K/J/L, como a
 * extensão Bookmarks), seleção rápida (Ctrl+Shift+Espaço) e modo de cópia (Ctrl+Shift+X).
 */
export function paneShortcut(e: KeyboardEvent): 'toggle' | 'prev' | 'next' | 'quick' | 'copy-mode' | null {
  // O AltGr chega como Ctrl+Alt: com o estado AltGraph ligado, a tecla é texto e segue.
  if (e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && !e.getModifierState('AltGraph')) {
    const op = e.code === 'KeyK' ? 'toggle' : e.code === 'KeyJ' ? 'prev' : e.code === 'KeyL' ? 'next' : null
    if (op) return op
  }
  if (!e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey) return null
  return e.code === 'Space' ? 'quick' : e.code === 'KeyX' ? 'copy-mode' : null
}
