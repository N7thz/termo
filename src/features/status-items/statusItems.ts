/** Itens próprios da barra de status: quais valem na pasta da aba e os limites (os mesmos do Rust). */

/** Como está nas configurações (`StatusItem` em src-tauri/src/settings.rs). */
export interface StatusItem {
  id: string
  label: string
  icon: string
  /** Uma linha, rodada no PowerShell. */
  command: string
  intervalSecs: number
  /** Só com a aba nesta pasta (ou dentro dela); vazio = em todas. */
  folder: string
  /** Roda na aba ao clicar; vazio = o clique atualiza o item. */
  clickCommand: string
  enabled: boolean
}

export const MAX_STATUS_ITEMS = 10
export const STATUS_SECS_MIN = 5
export const STATUS_SECS_MAX = 3600
export const MAX_STATUS_COMMAND = 500

const normalize = (p: string) => p.trim().replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()

/** A pasta da aba é a do item ou está dentro dela. */
export function inFolder(cwd: string | null, folder: string): boolean {
  const base = normalize(folder)
  if (!base) return true
  if (!cwd) return false
  const dir = normalize(cwd)
  return dir === base || dir.startsWith(`${base}\\`)
}

export function visibleItems(items: readonly StatusItem[], cwd: string | null): StatusItem[] {
  return items.filter((i) => i.enabled && inFolder(cwd, i.folder))
}

export function clampInterval(secs: number): number {
  if (!Number.isFinite(secs)) return 30
  return Math.min(STATUS_SECS_MAX, Math.max(STATUS_SECS_MIN, Math.round(secs)))
}

export function newItem(items: readonly StatusItem[]): StatusItem {
  let n = items.length + 1
  while (items.some((i) => i.id === `item-${n}`)) n++
  return {
    id: `item-${n}`,
    label: '',
    icon: 'terminal',
    command: '',
    intervalSecs: 30,
    folder: '',
    clickCommand: '',
    enabled: true,
  }
}

/**
 * Importar configurações: um item roda sozinho, então o que vier do arquivo entra desligado, a não ser que já
 * exista aqui igual (aí fica como está).
 */
export function mergeImported(current: readonly StatusItem[], incoming: readonly StatusItem[]): StatusItem[] {
  const out = [...current]
  for (const item of incoming) {
    const at = out.findIndex((c) => c.id === item.id)
    const mine = out[at]
    const same =
      mine && mine.command === item.command && mine.clickCommand === item.clickCommand && mine.folder === item.folder
    const next = { ...item, enabled: same ? mine.enabled : false }
    if (at === -1) out.push(next)
    else out[at] = next
  }
  return out.slice(0, MAX_STATUS_ITEMS)
}
