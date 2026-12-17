import { expect, test } from 'bun:test'
import { copiedNote, copiedSelectionNote, programCopiedNote, shellFamilyOf } from './notes'

test('família do shell', () => {
  expect(shellFamilyOf('wsl:Ubuntu')).toBe('wsl')
  expect(shellFamilyOf('ssh:servidor')).toBe('bash')
  expect(shellFamilyOf('cmd')).toBe('cmd')
})

test('avisos de cópia', () => {
  expect(copiedNote('abc')).toBe('Copiado: abc')
  expect(copiedNote('x'.repeat(80))).toBe(`Copiado: ${'x'.repeat(59)}…`)
  expect(copiedSelectionNote('a\nb')).toBe('Copiadas 2 linhas')
  expect(programCopiedNote('abc')).toBe('Programa copiou 3 caracteres')
  expect(programCopiedNote('a\nb\nc')).toBe('Programa copiou 3 linhas')
})
