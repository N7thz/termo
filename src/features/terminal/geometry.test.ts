import { expect, test } from 'bun:test'
import { bufferRowAt, suggestionsPosition } from './geometry'

const screen = { left: 20, top: 10, width: 800, height: 400 }
const area = { left: 0, top: 0, width: 840, height: 500 }

test('linha do buffer sob o mouse', () => {
  const g = { top: 10, cellH: 20 }
  expect(bufferRowAt(51, g, 20, 100)).toBe(102)
  expect(bufferRowAt(5, g, 20, 100)).toBeNull()
  expect(bufferRowAt(500, g, 20, 100)).toBeNull()
})

test('a lista abre para cima com espaço, senão para baixo, sem passar da borda', () => {
  const grid = { cols: 80, rows: 20, inputColumn: 2 }
  expect(suggestionsPosition(screen, area, { ...grid, cursorY: 10 })).toEqual({ left: 40, bottom: 294 })
  expect(suggestionsPosition(screen, area, { ...grid, cursorY: 0 })).toEqual({ left: 40, top: 34 })
  expect(suggestionsPosition(screen, area, { ...grid, cursorY: 0, inputColumn: 79 }).left).toBe(560)
})
