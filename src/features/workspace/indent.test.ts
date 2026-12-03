import { describe, expect, test } from 'bun:test'
import { indentLevels, treeRows } from './indent'

const levels = (list: { key: number; parent?: number }[]) => [...indentLevels(list).values()]

describe('indentLevels', () => {
  test('filhas e netas logo abaixo da mãe', () => {
    expect(
      levels([{ key: 1 }, { key: 2, parent: 1 }, { key: 3, parent: 2 }, { key: 4, parent: 1 }, { key: 5 }]),
    ).toEqual([0, 1, 2, 1, 0])
  })

  test('outra aba no meio corta o recuo', () => {
    expect(levels([{ key: 1 }, { key: 2 }, { key: 3, parent: 1 }])).toEqual([0, 0, 0])
  })

  test('mãe em outra lista ou depois da filha: sem recuo', () => {
    expect(levels([{ key: 3, parent: 9 }, { key: 4, parent: 5 }, { key: 5 }])).toEqual([0, 0, 0])
  })

  test('recuo tem teto', () => {
    const chain = Array.from({ length: 6 }, (_, i) => ({ key: i + 1, parent: i === 0 ? undefined : i }))
    expect(levels(chain)).toEqual([0, 1, 2, 3, 3, 3])
  })
})

describe('treeRows', () => {
  // 1 abriu 2 e 4; 2 abriu 3; 5 é solta.
  const list = [{ key: 1 }, { key: 2, parent: 1 }, { key: 3, parent: 2 }, { key: 4, parent: 1 }, { key: 5 }]
  const keys = (rows: { tab: { key: number } }[]) => rows.map((r) => r.tab.key)

  test('aberta: todas as linhas, com a contagem de descendentes', () => {
    const rows = treeRows(list, new Set())
    expect(keys(rows)).toEqual([1, 2, 3, 4, 5])
    expect(rows.map((r) => r.descendants)).toEqual([3, 1, 0, 0, 0])
    expect(rows.every((r) => !r.collapsed)).toBe(true)
  })

  test('mãe recolhida esconde filhas e netas', () => {
    const rows = treeRows(list, new Set([1]))
    expect(keys(rows)).toEqual([1, 5])
    expect(rows[0].collapsed).toBe(true)
    expect(rows[0].hidden.map((t) => t.key)).toEqual([2, 3, 4])
  })

  test('recolher um ramo do meio mantém as irmãs', () => {
    expect(keys(treeRows(list, new Set([2])))).toEqual([1, 2, 4, 5])
  })

  test('aba sem filhas não recolhe', () => {
    expect(keys(treeRows(list, new Set([5, 3])))).toEqual([1, 2, 3, 4, 5])
  })

  test('ramo com a aba ativa fica aberto', () => {
    const rows = treeRows(list, new Set([1]), 3)
    expect(keys(rows)).toEqual([1, 2, 3, 4, 5])
    expect(rows[0].collapsed).toBe(false)
  })

  test('descendentes além do teto do recuo continuam no ramo', () => {
    const chain = Array.from({ length: 6 }, (_, i) => ({ key: i + 1, parent: i === 0 ? undefined : i }))
    expect(keys(treeRows(chain, new Set([4])))).toEqual([1, 2, 3, 4])
  })
})
