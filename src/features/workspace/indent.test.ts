import { describe, expect, test } from 'bun:test'
import { indentLevels } from './indent'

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
