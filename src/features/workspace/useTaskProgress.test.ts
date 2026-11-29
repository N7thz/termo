import { describe, expect, test } from 'bun:test'
import { tasksFrom } from './useTaskProgress'

const progress = (done: number, total: number, atual: string | null) => ({
  done,
  total,
  pct: total ? Math.round((done / total) * 100) : 0,
  etaMs: null,
  atual,
  elapsed: 1000,
})

describe('tasksFrom', () => {
  test('liga cada aba ao plano da sua conversa no coord', () => {
    const state = {
      sessions: {
        'aaa-1': { last: 1, plan: { titulo: 'Card', started: 0, steps: [] }, progress: progress(2, 4, 'card') },
        'bbb-2': { last: 1 },
        'ccc-3': { last: 1, progress: progress(0, 0, null) },
      },
    }
    const out = tasksFrom(
      state,
      new Map([
        [1, 'aaa-1'],
        [2, 'bbb-2'],
        [3, 'ccc-3'],
        [4, 'sem-registro'],
      ]),
    )
    expect([...out.keys()]).toEqual([1])
    expect(out.get(1)).toMatchObject({ done: 2, total: 4, atual: 'card', titulo: 'Card' })
  })

  test('sem resposta do coord, nenhuma aba tem plano', () => {
    expect(tasksFrom(null, new Map([[1, 'aaa-1']])).size).toBe(0)
  })
})
