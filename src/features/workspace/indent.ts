/** Recuo das abas na lateral: a aba aberta por outra (`Tab.parent`) fica recuada logo abaixo da mãe. */

/** Maior recuo, para a lateral estreita não comer o nome da aba. */
export const MAX_INDENT = 3

type Item = { key: number; parent?: number }

/** Profundidade sem teto de cada aba da lista, na ordem (veja `indentLevels`). */
function depths(list: readonly Item[]): number[] {
  // Pilha das abas acima que ainda podem ter filhas logo abaixo (a cadeia de mães da última aba).
  const chain: number[] = []
  return list.map((t) => {
    const at = t.parent == null ? -1 : chain.lastIndexOf(t.parent)
    chain.length = at + 1
    const depth = chain.length
    chain.push(t.key)
    return depth
  })
}

/**
 * Nível de cada aba de uma lista da lateral (um grupo ou as soltas), na ordem da tela. Uma aba recua quando a mãe
 * está antes dela na mesma lista e tudo entre as duas também descende da mãe; senão fica no nível 0.
 */
export function indentLevels(list: readonly Item[]): Map<number, number> {
  const d = depths(list)
  return new Map(list.map((t, i) => [t.key, Math.min(d[i], MAX_INDENT)]))
}

/** Uma linha da árvore da lateral. */
export interface TreeRow<T extends Item> {
  tab: T
  /** Recuo na tela (com teto). */
  level: number
  /** Quantas abas descendem desta logo abaixo (filhas, netas...): com alguma, a aba ganha o botão de recolher. */
  descendants: number
  /** Recolhida: as descendentes não aparecem. */
  collapsed: boolean
  /** As descendentes escondidas (só quando recolhida), para a mãe avisar se alguma precisa de atenção. */
  hidden: T[]
}

/**
 * Linhas visíveis da lista, no jeito de file tree: a aba recolhida esconde as descendentes. Um ramo com a aba
 * `active` dentro fica aberto mesmo recolhido, para a aba em uso nunca sumir da lateral.
 */
export function treeRows<T extends Item>(
  list: readonly T[],
  collapsed: ReadonlySet<number>,
  active?: number | null,
): TreeRow<T>[] {
  const d = depths(list)
  const count = list.map((_, i) => {
    let j = i + 1
    while (j < list.length && d[j] > d[i]) j++
    return j - i - 1
  })
  const rows: TreeRow<T>[] = []
  for (let i = 0; i < list.length; i++) {
    const n = count[i]
    const below = list.slice(i + 1, i + 1 + n)
    const holdsActive = active != null && below.some((t) => t.key === active)
    const shut = n > 0 && collapsed.has(list[i].key) && !holdsActive
    rows.push({
      tab: list[i],
      level: Math.min(d[i], MAX_INDENT),
      descendants: n,
      collapsed: shut,
      hidden: shut ? below : [],
    })
    if (shut) i += n
  }
  return rows
}
