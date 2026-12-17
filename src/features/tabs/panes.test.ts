import { expect, test } from 'bun:test'
import { paneStyle } from './panes'

const panes = new Map([
  [1, { x: 0, y: 0, w: 0.5, h: 1 }],
  [2, { x: 0.5, y: 0, w: 0.5, h: 1 }],
])

test('posição do painel; com zoom a ativa ocupa o cartão', () => {
  expect(paneStyle(panes, false, 1, 2)).toEqual({ left: '50%', top: '0%', width: '50%', height: '100%' })
  expect(paneStyle(panes, true, 1, 1)).toBeUndefined()
  expect(paneStyle(panes, true, 1, 2)).toBeDefined()
  expect(paneStyle(panes, false, 1, 3)).toBeUndefined()
  expect(paneStyle(undefined, false, 1, 1)).toBeUndefined()
})
