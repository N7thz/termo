import { expect, test } from 'bun:test'
import { isClaudePrompt, stepPrompt } from './promptNav'

test('prompt do Claude: > ou ❯ seguido de texto', () => {
  expect(isClaudePrompt('> corrige o teste')).toBe(true)
  expect(isClaudePrompt('❯ oi')).toBe(true)
  expect(isClaudePrompt('  > citação')).toBe(true)
  expect(isClaudePrompt('>')).toBe(false)
  expect(isClaudePrompt('a > b')).toBe(false)
})

test('passo entre prompts sem dar a volta', () => {
  const lines = [40, 10, 25]
  expect(stepPrompt(lines, 30, 'prev')).toBe(25)
  expect(stepPrompt(lines, 25, 'prev')).toBe(10)
  expect(stepPrompt(lines, 10, 'prev')).toBeNull()
  expect(stepPrompt(lines, 25, 'next')).toBe(40)
  expect(stepPrompt(lines, 40, 'next')).toBeNull()
  expect(stepPrompt([], 5, 'next')).toBeNull()
})
