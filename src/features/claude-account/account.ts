/**
 * Contas do Claude Code (pastas de configuração: `~/.claude` e as `~/.claude-*`), lidas em
 * src-tauri/src/claude_account.rs. A escolhida vale para o próximo `claude` aberto nas abas.
 */

export interface ClaudeAccount {
  /** Pasta de configuração (caminho completo). */
  dir: string
  default: boolean
  /** E-mail do login; vazio sem login. */
  email: string
  /** Nome do login ou, sem ele, o nome da pasta. */
  name: string
}

export interface ClaudeAccounts {
  accounts: ClaudeAccount[]
  /** Pasta da conta escolhida. */
  active: string
}

/** Tons do tema, um por conta na ordem da lista: dá para ver de relance em qual se está. */
const TONES = ['blue', 'magenta', 'green', 'yellow', 'cyan', 'red'] as const

export function sameDir(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .trim()
      .replace(/[\\/]+$/, '')
      .replace(/\//g, '\\')
      .toLowerCase()
  return norm(a) === norm(b)
}

export function indexOfDir(list: ClaudeAccount[], dir: string | null | undefined): number {
  if (!dir) return -1
  return list.findIndex((a) => sameDir(a.dir, dir))
}

/** Cor da conta pela posição; fora da lista (pasta desconhecida), o texto apagado. */
export function accountTone(index: number): string {
  if (index < 0) return 'var(--muted)'
  return `var(--tone-${TONES[index % TONES.length]}, var(--accent))`
}

/**
 * Nome curto para a barra: o primeiro nome do login ("Nathan Ferreira" → "Nathan"); sem nome de pessoa, o começo
 * do e-mail; sem login, o nome da pasta sem o `.claude-`.
 */
export function shortName(a: ClaudeAccount): string {
  const name = a.name.trim()
  const folderish = name.startsWith('.claude')
  if (name && !folderish && name !== 'Padrão') return name.split(/\s+/)[0]
  if (a.email) return a.email.split('@')[0]
  const rest = name.replace(/^\.claude[-_]?/, '')
  return rest || 'Padrão'
}

export interface AccountView {
  /** Conta mostrada na barra: a do Claude da aba ativa, se houver; senão a escolhida. */
  shown: ClaudeAccount | null
  shownIndex: number
  /** A aba ativa roda o Claude numa conta diferente da escolhida (aberta antes da troca, ou com `claude2`). */
  differs: boolean
  chosen: ClaudeAccount | null
}

export function accountView(data: ClaudeAccounts | null, tabDir: string | null): AccountView {
  if (!data) return { shown: null, shownIndex: -1, differs: false, chosen: null }
  const chosenIndex = indexOfDir(data.accounts, data.active)
  const chosen = data.accounts[chosenIndex] ?? null
  const tabIndex = indexOfDir(data.accounts, tabDir)
  if (tabIndex >= 0) {
    const shown = data.accounts[tabIndex]
    return { shown, shownIndex: tabIndex, differs: tabIndex !== chosenIndex, chosen }
  }
  return { shown: chosen, shownIndex: chosenIndex, differs: false, chosen }
}

/**
 * Nome do grupo de uma aba ao agrupar por projeto: com mais de uma conta, o Claude de cada conta fica no seu grupo
 * ("termo · Nathan"); abas sem Claude, ou com uma conta só, ficam no grupo do projeto.
 */
export function accountTopic(project: string, data: ClaudeAccounts | null, tabDir: string | null): string {
  if (!data || data.accounts.length < 2) return project
  const i = indexOfDir(data.accounts, tabDir)
  return i < 0 ? project : `${project} · ${shortName(data.accounts[i])}`
}

/**
 * Conta para onde levar a sessão quando a desta (`dir`) chega ao limite: a seguinte na lista, voltando ao começo.
 * `null` com uma conta só ou com `dir` fora da lista.
 */
export function nextAccount(data: ClaudeAccounts | null, dir: string | null | undefined): ClaudeAccount | null {
  if (!data || data.accounts.length < 2) return null
  const i = indexOfDir(data.accounts, dir)
  if (i < 0) return null
  return data.accounts[(i + 1) % data.accounts.length]
}
