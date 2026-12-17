/** Navegação entre os prompts do usuário (lógica pura). O uso está nos botões flutuantes do TerminalView. */

/** Linha de um prompt já enviado ao Claude Code: começa com `>` ou `❯` seguido do texto. */
export function isClaudePrompt(text: string): boolean {
  return /^\s{0,2}[>❯] \S/.test(text)
}

/** O prompt antes (ou depois) da linha `from`, sem dar a volta; `null` quando não há. `lines` em qualquer ordem. */
export function stepPrompt(lines: readonly number[], from: number, dir: 'prev' | 'next'): number | null {
  const sorted = [...lines].sort((a, b) => a - b)
  if (dir === 'next') return sorted.find((l) => l > from) ?? null
  return sorted.filter((l) => l < from).pop() ?? null
}

/**
 * De onde parte o próximo salto: o último prompt visitado se ele ainda está na tela; senão, o fim (quando a
 * tela está no fundo) ou o topo da tela.
 */
export function promptOrigin(
  last: number | null,
  view: { viewportY: number; baseY: number; rows: number; length: number },
) {
  if (last != null && last >= view.viewportY && last < view.viewportY + view.rows) return last
  return view.viewportY >= view.baseY ? view.length : view.viewportY
}
