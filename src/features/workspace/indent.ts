/** Recuo das abas na lateral: a aba aberta por outra (`Tab.parent`) fica recuada logo abaixo da mãe. */

/** Maior recuo, para a lateral estreita não comer o nome da aba. */
export const MAX_INDENT = 3

/**
 * Nível de cada aba de uma lista da lateral (um grupo ou as soltas), na ordem da tela. Uma aba recua quando a mãe
 * está antes dela na mesma lista e tudo entre as duas também descende da mãe; senão fica no nível 0.
 */
export function indentLevels(list: readonly { key: number; parent?: number }[]): Map<number, number> {
  const level = new Map<number, number>()
  // Pilha das abas acima que ainda podem ter filhas logo abaixo (a cadeia de mães da última aba).
  const chain: number[] = []
  for (const t of list) {
    const at = t.parent == null ? -1 : chain.lastIndexOf(t.parent)
    chain.length = at + 1
    level.set(t.key, Math.min(chain.length, MAX_INDENT))
    chain.push(t.key)
  }
  return level
}
