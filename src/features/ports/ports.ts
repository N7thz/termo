/** Lógica pura do painel de Portas: endereço, agrupamento, busca e textos. */

/** O que `port_list` devolve (src-tauri/src/ports.rs). */
export interface PortInfo {
  port: number
  pid: number
  /** Nome do executável; vazio se o processo já saiu. */
  process: string
  /** Endereços em que escuta (`0.0.0.0`, `127.0.0.1`, `::`...). */
  addresses: string[]
  /** Terminal da aba (desta janela) de cuja árvore o processo faz parte. */
  ptyId: number | null
  /** Faz parte de uma aba de outra janela. */
  otherWindow: boolean
  /** Serviço do Windows: escondido por padrão. */
  system: boolean
  /** Do Windows ou do próprio Termo: não dá para encerrar daqui. */
  protected: boolean
}

const EVERY = ['0.0.0.0', '::']
const LOOPBACK = /^(127\.|::1$)/

/** Endereço para abrir no navegador: `localhost`, ou o IP quando só escuta num que não é o desta máquina. */
export function portUrl(p: Pick<PortInfo, 'port' | 'addresses'>): string {
  const local = p.addresses.some((a) => EVERY.includes(a) || LOOPBACK.test(a))
  const [first] = p.addresses
  const host = local || !first ? 'localhost' : first.includes(':') ? `[${first}]` : first
  return `http://${host}:${p.port}`
}

/** Aceita conexões de outras máquinas da rede (não só desta). */
export function reachableFromNetwork(p: Pick<PortInfo, 'addresses'>): boolean {
  return p.addresses.some((a) => !LOOPBACK.test(a))
}

export function processLabel(p: Pick<PortInfo, 'process' | 'pid'>): string {
  return p.process || `processo ${p.pid}`
}

export interface PortGroups {
  /** Portas de processos abertos pelas abas (desta janela ou de outra). */
  tabs: PortInfo[]
  others: PortInfo[]
  /** Quantas do Windows ficaram escondidas. */
  hidden: number
}

/** Busca por porta, nome do processo ou PID; as das abas primeiro e as do Windows só se pedidas. */
export function groupPorts(ports: readonly PortInfo[], query: string, showSystem: boolean): PortGroups {
  const q = query.trim().toLowerCase()
  const match = (p: PortInfo) =>
    !q || String(p.port).startsWith(q) || p.process.toLowerCase().includes(q) || String(p.pid) === q
  const found = ports.filter(match).sort((a, b) => a.port - b.port || a.pid - b.pid)
  const tabs = found.filter((p) => p.ptyId != null || p.otherWindow)
  const rest = found.filter((p) => p.ptyId == null && !p.otherWindow)
  const others = showSystem ? rest : rest.filter((p) => !p.system)
  return { tabs, others, hidden: rest.length - others.length }
}

/** Quem ocupa a porta (para a barra do servidor com "porta ocupada"). */
export function ownersOf(ports: readonly PortInfo[], port: number): PortInfo[] {
  return ports.filter((p) => p.port === port)
}
