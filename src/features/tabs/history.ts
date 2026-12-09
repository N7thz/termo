/** Histórico das abas ativadas, para as setas voltar/avançar da barra de título (como um navegador). */
export interface TabHistory {
  keys: number[]
  /** Posição da aba atual em `keys`. */
  at: number
}

export const emptyHistory: TabHistory = { keys: [], at: -1 }

/** A aba `key` foi ativada (clique, atalho...): corta o "avançar" e entra no fim. Ativar a mesma não muda nada. */
export function visit(h: TabHistory, key: number): TabHistory {
  if (h.keys[h.at] === key) return h
  const keys = [...h.keys.slice(0, h.at + 1), key].slice(-50)
  return { keys, at: keys.length - 1 }
}

/** A aba anterior (`dir` -1) ou a seguinte (1) que ainda existe; `null` se não há. */
export function step(h: TabHistory, dir: -1 | 1, exists: (key: number) => boolean): TabHistory | null {
  for (let i = h.at + dir; i >= 0 && i < h.keys.length; i += dir) {
    if (exists(h.keys[i]) && h.keys[i] !== h.keys[h.at]) return { keys: h.keys, at: i }
  }
  return null
}
