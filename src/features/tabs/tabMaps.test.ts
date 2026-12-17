import { expect, test } from 'bun:test'
import { withAlert, withEntry, withProgress } from './tabMaps'

test('sem mudança, o mapa é o mesmo', () => {
  const map = new Map([[1, 'a']])
  expect(withEntry(map, 1, 'a')).toBe(map)
  expect(withEntry(map, 2, null)).toBe(map)
  expect(withEntry(map, 1, null).has(1)).toBe(false)
  const progress = new Map([[1, { state: 'normal' as const, value: 5 }]])
  expect(withProgress(progress, 1, { state: 'normal', value: 5 })).toBe(progress)
  expect(withProgress(progress, 1, { state: 'normal', value: 6 }).get(1)?.value).toBe(6)
})

test('o alerta soma ao que já havia', () => {
  const first = withAlert(new Map(), 1, (a) => ({ errors: a.errors + 1 }))
  expect(withAlert(first, 1, () => ({ trigger: 'x' })).get(1)).toEqual({ errors: 1, warnings: 0, trigger: 'x' })
})
