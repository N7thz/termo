import { describe, expect, test } from 'bun:test'
import { layoutGraph, refBadges, relativeDate } from './history'

const c = (hash: string, ...parents: string[]) => ({ hash, parents })

describe('layoutGraph', () => {
  test('linha reta fica numa coluna só', () => {
    const rows = layoutGraph([c('c', 'b'), c('b', 'a'), c('a')])
    expect(rows.map((r) => [r.lane, r.width])).toEqual([
      [0, 1],
      [0, 1],
      [0, 1],
    ])
    expect(rows[0].edges).toEqual([{ from: 0, to: 0, color: 0, half: 'bottom' }])
    expect(rows[2].edges).toEqual([{ from: 0, to: 0, color: 0, half: 'top' }])
  })

  test('merge abre uma coluna que volta no pai comum', () => {
    // M junta B (principal) e L (lado), os dois filhos de A.
    const rows = layoutGraph([c('M', 'B', 'L'), c('B', 'A'), c('L', 'A'), c('A')])
    expect(rows.map((r) => r.lane)).toEqual([0, 0, 1, 0])
    expect(rows[0].edges).toContainEqual({ from: 0, to: 1, color: 1, half: 'bottom' })
    // Em A as duas colunas se juntam.
    expect(rows[3].edges.map((e) => [e.from, e.to])).toEqual([
      [0, 0],
      [1, 0],
    ])
  })

  test('ponta de outra branch ganha coluna e cor próprias', () => {
    const rows = layoutGraph([c('x', 'a'), c('y', 'a'), c('a')])
    expect(rows[1].lane).toBe(1)
    expect(rows[1].color).not.toBe(rows[0].color)
  })

  test('as linhas de uma página não mudam quando chega a próxima', () => {
    const all = [c('M', 'B', 'L'), c('B', 'A'), c('L', 'A'), c('A')]
    expect(layoutGraph(all).slice(0, 2)).toEqual(layoutGraph(all.slice(0, 2)))
  })
})

describe('refBadges', () => {
  test('separa branch atual, locais, remotas e tags', () => {
    const refs = [
      'tag: refs/tags/v1',
      'refs/remotes/origin/HEAD',
      'refs/remotes/origin/main',
      'HEAD -> refs/heads/main',
    ]
    expect(refBadges(refs)).toEqual([
      { kind: 'head', name: 'main' },
      { kind: 'remote', name: 'origin/main' },
      { kind: 'tag', name: 'v1' },
    ])
    expect(refBadges(['HEAD'])).toEqual([{ kind: 'head', name: 'HEAD' }])
  })
})

test('data relativa em português', () => {
  const now = 1_000_000_000
  expect(relativeDate(now - 5, now)).toBe('agora')
  expect(relativeDate(now - 3 * 3600, now)).toBe('há 3 horas')
  expect(relativeDate(now - 86_400, now)).toBe('ontem')
  expect(relativeDate(now - 65 * 86_400, now)).toBe('há 2 meses')
})
