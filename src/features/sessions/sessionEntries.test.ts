import { expect, test } from 'bun:test'
import { sessionEntriesOf } from './sessionEntries'

test('liga as sessões vivas às abas e inclui a que ainda não apareceu', () => {
  const entries = sessionEntriesOf(
    [{ sessionId: 'a', name: 'api' }],
    new Map([
      [1, 'a'],
      [2, 'b'],
    ]),
  )
  expect(entries).toEqual([
    { sessionId: 'a', name: 'api', key: 1 },
    { sessionId: 'b', name: null, key: 2 },
  ])
})
