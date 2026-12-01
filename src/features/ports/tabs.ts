/**
 * Liga o terminal (`ptyId`) de um processo à aba desta janela. O App registra como procurar; o painel de
 * portas e a barra do servidor perguntam, sem passar a lista de abas por vários componentes.
 */

export interface PortTab {
  key: number
  /** "aba 2 · api". */
  label: string
}

type Resolver = (ptyId: number) => PortTab | null

let resolver: Resolver = () => null
let focus: (key: number) => void = () => {}

export function connectPortTabs(find: Resolver, go: (key: number) => void) {
  resolver = find
  focus = go
}

export const tabOfPty = (ptyId: number | null): PortTab | null => (ptyId == null ? null : resolver(ptyId))
export const goToTab = (key: number) => focus(key)

/** Pede para abrir o painel de portas (paleta). */
export const OPEN_PORTS_EVENT = 'termo:open-ports'
