import { expect, test } from 'bun:test'
import { asTypedLines, eraseInput } from './shellInput'

test('apaga o digitado e manda as linhas com Enter', () => {
  expect(eraseInput('ab')).toBe('\x1b[F\x7f\x7f')
  expect(eraseInput('')).toBe('\x1b[F')
  expect(asTypedLines('a\r\nb\nc')).toBe('a\rb\rc\r')
})
