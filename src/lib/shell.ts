/**
 * Citação de argumentos por shell, num lugar só: tarefas, scripts do package.json, caminhos colados e o `cd` do
 * botão da pasta usam estas regras. Os workflows têm um escape próprio, por contexto de aspas do PowerShell
 * (`features/workflows/params.ts`), e por isso só rodam no PowerShell.
 */

/** Família do shell da aba: muda só como os argumentos são citados. */
export type ShellFamily = 'pwsh' | 'powershell' | 'cmd' | 'bash' | 'wsl'

/** Família do shell pelo perfil da aba (`pwsh`, `cmd`, `wsl:Ubuntu`...); `null` em aba SSH. */
export function familyOfShell(shell: string): ShellFamily | null {
  if (shell.startsWith('ssh:')) return null
  if (shell.startsWith('wsl')) return 'wsl'
  return shell === 'cmd' || shell === 'bash' || shell === 'powershell' ? shell : 'pwsh'
}

export const isPowerShell = (family: ShellFamily | null): boolean => family === 'pwsh' || family === 'powershell'

/** O que cada shell aceita sem aspas. No PowerShell, `@` no começo seria splatting. */
const PLAIN: Record<ShellFamily, RegExp> = {
  pwsh: /^(?!@)[\w.\-/\\:=+@]+$/,
  powershell: /^(?!@)[\w.\-/\\:=+@]+$/,
  bash: /^[\w.\-/:=+@]+$/,
  wsl: /^[\w.\-/:=+@]+$/,
  cmd: /^[\w.\-/\\:=+@]+$/,
}

/** Aspas simples do PowerShell: nada dentro expande; a aspa vira duas. */
export const singleQuotePwsh = (s: string): string => `'${s.replaceAll("'", "''")}'`

/** Aspas simples POSIX (bash, WSL): nada dentro expande; a aspa fecha, entra escapada e reabre. */
export const singleQuotePosix = (s: string): string => `'${s.replaceAll("'", `'\\''`)}'`

/**
 * O valor como um argumento só, literal, para aquele shell. `always` cita mesmo quando não precisa.
 * `null` quando não há como citar com segurança: quebra de linha ou NUL (viraria outro comando) e, no cmd,
 * aspas, `%` e `!` (o cmd não tem escape confiável para eles dentro de aspas).
 */
export function quoteArg(value: string, family: ShellFamily, always = false): string | null {
  if (/[\r\n\0]/.test(value)) return null
  if (!always && PLAIN[family].test(value)) return value
  switch (family) {
    case 'bash':
    case 'wsl':
      return singleQuotePosix(value)
    case 'cmd':
      return /["%!]/.test(value) ? null : `"${value}"`
    default:
      return singleQuotePwsh(value)
  }
}

/** `C:\a\b` → `/<prefixo>c/a/b` (WSL: `/mnt/`, Git Bash: `/`). Caminho sem letra de unidade só troca as barras. */
export function unixPath(path: string, prefix: string): string {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(path)
  if (!m) return path.replaceAll('\\', '/')
  return `${prefix}${m[1].toLowerCase()}/${m[2].replaceAll('\\', '/')}`
}

/**
 * Comando que entra na pasta `dir` (caminho do Windows) naquele shell; `null` se não dá para citar.
 * PowerShell: `-LiteralPath`, para colchetes não virarem curinga. cmd: `/d`, para trocar de unidade junto.
 */
export function cdCommand(dir: string, family: ShellFamily = 'pwsh'): string | null {
  if (/[\r\n\0]/.test(dir)) return null
  switch (family) {
    case 'bash':
      return `cd ${singleQuotePosix(unixPath(dir, '/'))}`
    case 'wsl':
      return `cd ${singleQuotePosix(unixPath(dir, '/mnt/'))}`
    case 'cmd':
      return /["%!]/.test(dir) ? null : `cd /d "${dir}"`
    default:
      return `Set-Location -LiteralPath ${singleQuotePwsh(dir)}`
  }
}
