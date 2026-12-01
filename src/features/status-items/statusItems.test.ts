import { expect, test } from 'bun:test'
import { clampInterval, inFolder, mergeImported, newItem, type StatusItem, visibleItems } from './statusItems'

const item = (id: string, extra: Partial<StatusItem> = {}): StatusItem => ({
  ...newItem([]),
  id,
  command: `cmd-${id}`,
  ...extra,
})

test('vale na pasta e dentro dela, ou em todas', () => {
  expect(inFolder('D:\\proj\\web', 'd:/proj/')).toBe(true)
  expect(inFolder('D:\\proj', 'D:\\proj')).toBe(true)
  expect(inFolder('D:\\projeto', 'D:\\proj')).toBe(false)
  expect(inFolder(null, 'D:\\proj')).toBe(false)
  expect(inFolder(null, '  ')).toBe(true)
  const list = [item('a'), item('b', { folder: 'D:\\x' }), item('c', { enabled: false })]
  expect(visibleItems(list, 'D:\\y').map((i) => i.id)).toEqual(['a'])
  expect(visibleItems(list, 'D:\\x\\z').map((i) => i.id)).toEqual(['a', 'b'])
})

test('intervalo e id novo', () => {
  expect([clampInterval(1), clampInterval(99_999), clampInterval(Number.NaN), clampInterval(7.6)]).toEqual([
    5, 3600, 30, 8,
  ])
  expect(newItem([item('item-2')]).id).toBe('item-3')
})

test('importados entram desligados, os iguais ficam como estão', () => {
  const current = [item('a', { enabled: true }), item('b')]
  const merged = mergeImported(current, [
    item('a', { label: 'novo nome', enabled: false }),
    item('b', { command: 'outro' }),
    item('c'),
  ])
  expect(merged.map((i) => [i.id, i.enabled, i.label])).toEqual([
    ['a', true, 'novo nome'],
    ['b', false, ''],
    ['c', false, ''],
  ])
})
