import type { Terminal } from '@xterm/xterm'
import { errorForClaude } from '../blocks/blockExport'
import type { CommandBlocks } from '../blocks/commandBlocks'
import type { TerminalActions } from '../context-menu/types'
import type { BookmarkOp } from './bookmarkControls'
import type { Pty } from './ptySession'

interface Options {
  term: Terminal
  pty: Pty
  blocks: Pick<CommandBlocks, 'lastFailed'>
  copy: () => void
  paste: () => void
  find: () => void
  quickSelect: () => void
  copyMode: () => void
  openSelectionAsFile: () => void
  menuOpenChange: (open: boolean) => void
  bookmark: (op: BookmarkOp) => void
  bookmarkCount: () => number
  command: (text: string, run: boolean) => void
  fixWithClaude: (text: string) => void
  server: NonNullable<TerminalActions['server']>
  /** Uma linha foi enviada pelo `write` (digitar em vários painéis). */
  submitted: () => void
}

/** As ações do xterm entregues ao menu do botão direito (e à lateral, ao `termo` etc.) pelo `onActions`. */
export function terminalActions(o: Options): TerminalActions {
  const { term, pty, blocks } = o
  return {
    hasSelection: () => term.hasSelection(),
    copy: () => {
      o.copy()
      term.focus()
    },
    paste: () => {
      o.paste()
      term.focus()
    },
    selectAll: () => term.selectAll(),
    clear: () => {
      term.clear()
      term.focus()
    },
    find: o.find,
    quickSelect: o.quickSelect,
    copyMode: o.copyMode,
    openSelectionAsFile: o.openSelectionAsFile,
    menuOpenChange: o.menuOpenChange,
    bookmark: o.bookmark,
    bookmarkCount: o.bookmarkCount,
    command: o.command,
    pasteText: (text) => {
      term.focus()
      term.paste(text)
    },
    sendText: (text) => {
      term.focus()
      term.paste(text)
      // O Enter separado da colagem: dentro dela o Claude Code trataria como quebra de linha.
      window.setTimeout(() => pty.send('\r'), 120)
    },
    hasFailure: () => blocks.lastFailed() != null,
    fixLastError: () => {
      const failed = blocks.lastFailed()
      if (failed) o.fixWithClaude(errorForClaude(failed))
    },
    ptyId: () => pty.id,
    server: o.server,
    write: (data) => {
      if (pty.exited) return
      if (data.includes('\r')) o.submitted()
      pty.send(data)
    },
  }
}
