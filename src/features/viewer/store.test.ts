import { describe, expect, test } from 'bun:test'
import { adopt, type Entry, push, topOf } from './store'

const view = (id: number, tab: number | null): Entry => ({
  id,
  tab,
  screen: { kind: 'view', path: `${id}`, cwd: null },
})
const edit = (id: number, tab: number | null): Entry => ({ id, tab, screen: { kind: 'edit', path: `${id}` } })
const ids = (list: Entry[]) => list.map((e) => e.id)

describe('telas abertas', () => {
  test('visualizador substitui o da mesma aba e não mexe nas outras', () => {
    const list = push(push(push([], view(1, 1)), view(2, 2)), view(3, 1))
    expect(ids(list)).toEqual([2, 3])
    expect(topOf(list, 1)?.id).toBe(3)
    expect(topOf(list, 2)?.id).toBe(2)
  })

  test('edições fazem fila e o visualizador fica por cima', () => {
    let list = push(push([], edit(1, 1)), edit(2, 1))
    expect(topOf(list, 1)?.id).toBe(1)
    list = push(list, view(3, 1))
    expect(topOf(list, 1)?.id).toBe(3)
    expect(ids(list)).toEqual([2, 1, 3])
  })

  test('aba fechada: o editor passa para a ativa, o visualizador fecha', () => {
    const list = [view(1, 5), edit(2, 5), view(3, 1)]
    expect(adopt(list, [1], 1)).toEqual([edit(2, 1), view(3, 1)])
    const same = [view(3, 1)]
    expect(adopt(same, [1], 1)).toBe(same)
  })

  test('sem aba, a tela aparece em qualquer lugar', () => {
    expect(topOf([view(1, null)], 4)?.id).toBe(1)
  })
})
