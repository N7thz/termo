import { expect, test } from 'bun:test'
import { stepBookmark } from './bookmarks'

test('stepBookmark anda nos dois sentidos e dá a volta', () => {
  const lines = [40, 10, 25]
  expect(stepBookmark(lines, 12, 'next')).toBe(25)
  expect(stepBookmark(lines, 40, 'next')).toBe(10)
  expect(stepBookmark(lines, 25, 'prev')).toBe(10)
  expect(stepBookmark(lines, 10, 'prev')).toBe(40)
  expect(stepBookmark([], 3, 'next')).toBeNull()
})
