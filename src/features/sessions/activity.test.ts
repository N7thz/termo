import { expect, test } from 'bun:test'
import { laneCounts, lanes, ticks } from './activity'
import type { SessionPeek, TabSummary } from './board'

const tab = (num: number, sessionId: string | null): TabSummary => ({
  key: num,
  num,
  title: `aba ${num}`,
  kind: sessionId ? 'claude' : 'shell',
  cwd: 'D:/p',
  agent: null,
  sessionId,
  server: null,
})
const peek = (events: SessionPeek['events']): SessionPeek => ({
  lastPrompt: null,
  lastPromptAt: null,
  lastReply: null,
  lastReplyAt: null,
  files: [],
  name: null,
  status: null,
  events,
})

test('uma faixa por aba com Claude, só com o que caiu na janela', () => {
  const now = Date.parse('2026-11-30T14:00:00Z')
  const out = lanes(
    [tab(3, 'b'), tab(1, 'a'), tab(2, null)],
    {
      a: peek([
        { kind: 'prompt', at: '2026-11-30T09:00:00Z', text: 'velho' },
        { kind: 'prompt', at: '2026-11-30T12:00:00Z', text: 'arruma' },
        { kind: 'commit', at: '2026-11-30T13:00:00Z', text: 'abc1234 feat' },
      ]),
    },
    now,
    4,
  )
  expect(out.map((l) => l.tab.num)).toEqual([1, 3])
  expect(out[0].events.map((e) => [e.text, e.x])).toEqual([
    ['arruma', 0.5],
    ['abc1234 feat', 0.75],
  ])
  expect(out[0].loading).toBe(false)
  expect(out[1].loading).toBe(true)
  expect(laneCounts(out[0].events)).toEqual({ prompt: 1, reply: 0, commit: 1 })
})

test('marcas de hora ficam dentro da janela e em ordem', () => {
  const now = new Date(2026, 10, 30, 14, 20).getTime()
  const four = ticks(now, 4)
  expect(four.map((t) => t.label)).toEqual(['11:00', '12:00', '13:00', '14:00'])
  expect(four.every((t) => t.x > 0 && t.x <= 1)).toBe(true)
  const two = ticks(now, 2)
  expect(two[0].label).toBe('12:30')
  expect(two.at(-1)?.label).toBe('14:00')
  const eight = ticks(now, 8)
  expect(eight.map((t) => t.label)).toEqual(['08:00', '10:00', '12:00', '14:00'])
})
