/**
 * O que está aberto dentro do Termo (visualizador, editor do `termo edit` e `termo diff`). Cada tela
 * pertence a uma aba: trocar de aba mostra o terminal dela, e voltar traz a tela de volta como estava.
 * Quem abre (links da saída, busca, seleção rápida, `termo`) chama as funções daqui; quem desenha é o
 * `ViewerHost`.
 */

export type Screen =
  | { kind: 'view'; path: string; cwd: string | null; line?: number; column?: number }
  | { kind: 'diff'; left: string; right: string }
  /** `done` responde ao `termo edit --wait`; com texto, o comando falha com ele. */
  | { kind: 'edit'; path: string; done?: (error?: string) => void }

export interface Entry {
  id: number
  /** Aba dona da tela; `null` sem nenhuma aba aberta. */
  tab: number | null
  screen: Screen
}

/**
 * Pilha de telas: a última de uma aba é a que aparece. Visualizador e diff substituem um ao outro e
 * ficam por cima; os pedidos de edição fazem fila por ordem de chegada, sem perder o que se digita.
 */
export function push(entries: readonly Entry[], entry: Entry): Entry[] {
  if (entry.screen.kind !== 'edit') {
    const rest = entries.filter((e) => e.tab !== entry.tab || e.screen.kind === 'edit')
    return [...rest, entry]
  }
  const first = entries.findIndex((e) => e.tab === entry.tab && e.screen.kind === 'edit')
  const at = first < 0 ? entries.length : first
  return [...entries.slice(0, at), entry, ...entries.slice(at)]
}

/** Aba fechada: o editor passa para a aba ativa (não se perde texto); o resto fecha junto. */
export function adopt(entries: readonly Entry[], tabs: readonly number[], active: number | null): Entry[] {
  const alive = new Set(tabs)
  if (entries.every((e) => e.tab == null || alive.has(e.tab))) return entries as Entry[]
  return entries.flatMap((e) => {
    if (e.tab == null || alive.has(e.tab)) return [e]
    return e.screen.kind === 'edit' ? [{ ...e, tab: active }] : []
  })
}

/** A tela que aparece na aba. */
export function topOf(entries: readonly Entry[], active: number | null): Entry | undefined {
  return [...entries].reverse().find((e) => e.tab === active || e.tab == null)
}

let entries: Entry[] = []
let nextId = 1
let activeTab: number | null = null
const listeners = new Set<() => void>()

function set(next: Entry[]) {
  if (next === entries) return
  entries = next
  for (const listener of listeners) listener()
}

export const viewerStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  get: () => entries,
  /** O host avisa quais abas existem e qual é a ativa. */
  sync(tabs: readonly number[], active: number | null) {
    activeTab = active
    set(adopt(entries, tabs, active))
  },
  open(screen: Screen, tab: number | null = activeTab) {
    set(push(entries, { id: nextId++, tab, screen }))
  },
  close(id: number) {
    set(entries.filter((e) => e.id !== id))
  },
}

export function openViewer(file: { path: string; cwd?: string | null; line?: number; column?: number }) {
  viewerStore.open({ kind: 'view', ...file, cwd: file.cwd ?? null })
}
