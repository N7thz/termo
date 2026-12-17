import type { TerminalActions, TerminalMenuAction } from './types'

export interface TerminalMenuContext {
  newShell: () => void
  newClaude: () => void
  openThemes: () => void
  openSettings: () => void
  close: () => void
}

/** Executa o item escolhido no menu do botão direito do terminal. */
export function runTerminalMenuAction(
  term: TerminalActions | undefined,
  action: TerminalMenuAction,
  app: TerminalMenuContext,
) {
  switch (action) {
    case 'copy':
      return term?.copy()
    case 'selection-file':
      // Depois de o menu fechar e devolver o foco, para o card não fechar junto.
      return void requestAnimationFrame(() => term?.openSelectionAsFile?.())
    case 'paste':
      return term?.paste()
    case 'select-all':
      return term?.selectAll()
    case 'clear':
      return term?.clear()
    case 'find':
      return term?.find()
    case 'quick-select':
      // O menu devolve o foco ao fechar; o rAF espera isso para a camada ficar com o teclado.
      return void requestAnimationFrame(() => term?.quickSelect?.())
    case 'copy-mode':
      return void requestAnimationFrame(() => term?.copyMode?.())
    case 'bookmark':
      return term?.bookmark?.('toggle')
    case 'bookmarks-clear':
      return term?.bookmark?.('clear')
    case 'fix-last-error':
      return term?.fixLastError?.()
    case 'new-shell':
      return app.newShell()
    case 'new-claude':
      return app.newClaude()
    case 'themes':
      return app.openThemes()
    case 'settings':
      return app.openSettings()
    case 'close':
      return app.close()
  }
}
