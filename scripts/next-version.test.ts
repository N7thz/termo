import { describe, expect, test } from 'bun:test'
import { applyBump, bumpOf, nextVersion } from './next-version'

describe('bumpOf', () => {
  test('feat sobe a minor e fix o patch', () => {
    expect(bumpOf('feat: menu novo')).toBe('minor')
    expect(bumpOf('feat(ui): menu novo')).toBe('minor')
    expect(bumpOf('fix: corrige o cursor')).toBe('patch')
    expect(bumpOf('fix(pty): corrige o cursor')).toBe('patch')
  })

  test('docs, chore, test, refactor e textos soltos não geram versão', () => {
    for (const msg of [
      'docs: readme',
      'chore: versão 0.3.2',
      'test: mais casos',
      'refactor: limpa',
      'Merge branch x',
      'feature: sem padrão',
      'feat sem dois pontos',
    ]) {
      expect(bumpOf(msg)).toBeNull()
    }
  })

  test('"!" ou BREAKING CHANGE sobem a major', () => {
    expect(bumpOf('feat!: troca o formato')).toBe('major')
    expect(bumpOf('refactor(api)!: remove comando')).toBe('major')
    expect(bumpOf('fix: algo\n\nBREAKING CHANGE: o atalho mudou')).toBe('major')
    expect(bumpOf('chore: algo\r\n\r\nBREAKING-CHANGE: config nova')).toBe('major')
  })

  test('"BREAKING CHANGE" no meio de uma frase não conta', () => {
    expect(bumpOf('docs: explica o que é um BREAKING CHANGE: nada')).toBeNull()
  })
})

describe('nextVersion', () => {
  test('usa o maior salto entre os commits', () => {
    expect(nextVersion('0.3.2', ['fix: a', 'feat: b', 'docs: c'])).toBe('0.4.0')
    expect(nextVersion('0.3.2', ['fix: a', 'chore: b'])).toBe('0.3.3')
    expect(nextVersion('v0.3.2', ['feat: a', 'fix!: b'])).toBe('1.0.0')
  })

  test('sem feat/fix/breaking não há versão', () => {
    expect(nextVersion('0.3.2', [])).toBeNull()
    expect(nextVersion('0.3.2', ['docs: a', 'chore: b', 'test: c', 'refactor: d'])).toBeNull()
  })

  test('applyBump zera os números abaixo e recusa versão inválida', () => {
    expect(applyBump('1.2.3', 'major')).toBe('2.0.0')
    expect(applyBump('1.2.3', 'minor')).toBe('1.3.0')
    expect(applyBump('1.2.3-beta.1', 'patch')).toBe('1.2.4')
    expect(() => applyBump('abc', 'patch')).toThrow()
  })
})
