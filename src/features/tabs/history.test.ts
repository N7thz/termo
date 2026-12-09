import { describe, expect, test } from 'bun:test'
import { emptyHistory, step, visit } from './history'

describe('histórico de abas', () => {
  const all = () => true
  const h = [1, 2, 3].reduce(visit, emptyHistory)

  test('volta e avança, e visitar corta o avançar', () => {
    const back = step(h, -1, all)
    expect(back?.keys[back.at]).toBe(2)
    expect(back && step(back, 1, all)?.at).toBe(2)
    const branched = visit(back ?? h, 4)
    expect(branched.keys).toEqual([1, 2, 4])
    expect(step(branched, 1, all)).toBeNull()
  })

  test('pula abas fechadas e para nas pontas', () => {
    const back = step(h, -1, (k) => k !== 2)
    expect(back?.keys[back.at]).toBe(1)
    expect(step({ keys: [1], at: 0 }, -1, all)).toBeNull()
  })

  test('ativar a mesma aba não repete', () => {
    expect(visit(h, 3)).toBe(h)
  })
})
