import { expect, test } from 'bun:test'
import { fileName, folderOf, formatSize, isImage, isMarkdown, languageOf, windowOf } from './files'
import { LANGUAGES } from './highlight'

test('linguagem pelo nome e pela extensão', () => {
  expect(languageOf('D:\\x\\src\\App.TSX')).toBe('tsx')
  expect(languageOf('a/Dockerfile')).toBe('docker')
  expect(languageOf('.git/COMMIT_EDITMSG')).toBe('git-commit')
  expect(languageOf('.env.local')).toBe('dotenv')
  expect(languageOf('LICENSE')).toBeNull()
  expect(languageOf('foto.png')).toBeNull()
})

test('toda linguagem reconhecida tem gramática para carregar', () => {
  const names = [
    'a.ts',
    'a.json',
    'a.sh',
    'a.bat',
    'a.ps1',
    'a.mdx',
    'a.proto',
    'a.astro',
    'Makefile',
    'git-rebase-todo',
  ]
  for (const name of names) expect(LANGUAGES[languageOf(name) ?? '']).toBeDefined()
})

test('caminhos, tipos e tamanhos', () => {
  expect(fileName('a\\b\\c.md')).toBe('c.md')
  expect(folderOf('a/b/c.md')).toBe('a/b')
  expect(folderOf('c.md')).toBe('')
  expect(isMarkdown('README.MD')).toBe(true)
  expect(isImage('x.svg')).toBe(false)
  expect(formatSize(10)).toBe('10 B')
  expect(formatSize(1536)).toBe('1,5 KB')
  expect(formatSize(3 * 1024 * 1024)).toBe('3 MB')
})

test('janela de linhas em volta da pedida', () => {
  expect(windowOf(10, 5, 100)).toEqual({ start: 0, end: 10 })
  expect(windowOf(1000, undefined, 100)).toEqual({ start: 0, end: 100 })
  expect(windowOf(1000, 500, 100)).toEqual({ start: 449, end: 549 })
  expect(windowOf(1000, 999, 100)).toEqual({ start: 900, end: 1000 })
})
