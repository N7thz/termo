/** Textos e conversões pequenas do terminal. */

export type ShellFamily = 'pwsh' | 'powershell' | 'cmd' | 'bash' | 'wsl'

/** Família do shell que o backend abriu (`wsl:Ubuntu` é WSL; o SSH se comporta como bash). */
export const shellFamilyOf = (shell: string): ShellFamily =>
  shell.startsWith('wsl') ? 'wsl' : shell.startsWith('ssh:') ? 'bash' : (shell as ShellFamily)

/** "Copiado: …", encurtando o texto longo. */
export const copiedNote = (text: string) => `Copiado: ${text.length > 60 ? `${text.slice(0, 59)}…` : text}`

/** Aviso do modo de cópia: várias linhas viram só a contagem. */
export const copiedSelectionNote = (text: string) => {
  const lines = text.split('\n').length
  return lines > 1 ? `Copiadas ${lines} linhas` : copiedNote(text)
}

/** Aviso de que um programa trocou a área de transferência (OSC 52). */
export const programCopiedNote = (text: string) => {
  const lines = text.split('\n').length
  return lines > 1 ? `Programa copiou ${lines} linhas` : `Programa copiou ${text.length} caracteres`
}
