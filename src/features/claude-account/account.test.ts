import { describe, expect, test } from 'bun:test'
import {
  accountTone,
  accountTopic,
  accountView,
  type ClaudeAccount,
  type ClaudeAccounts,
  nextAccount,
  sameDir,
  shortName,
} from './account'

const acc = (dir: string, email: string, name: string, def = false): ClaudeAccount => ({
  dir,
  email,
  name,
  default: def,
})

const empresa = acc('C:\\Users\\u\\.claude', 'suporte@empresa.com', 'Empresa', true)
const pessoal = acc('C:\\Users\\u\\.claude-conta2', 'eu@gmail.com', 'Fulano Silva')

describe('shortName', () => {
  test('primeiro nome do login', () => {
    expect(shortName(pessoal)).toBe('Fulano')
    expect(shortName(empresa)).toBe('Empresa')
  })
  test('sem nome de pessoa: começo do e-mail; sem login: a pasta', () => {
    expect(shortName(acc('C:\\u\\.claude-x', 'b@x.com', '.claude-x'))).toBe('b')
    expect(shortName(acc('C:\\u\\.claude-trabalho', '', '.claude-trabalho'))).toBe('trabalho')
    expect(shortName(acc('C:\\u\\.claude', '', 'Padrão', true))).toBe('Padrão')
  })
})

test('sameDir ignora maiúsculas, barras e a barra final', () => {
  expect(sameDir('c:/users/u/.claude-conta2/', 'C:\\Users\\u\\.claude-conta2')).toBe(true)
  expect(sameDir('C:\\a', 'C:\\b')).toBe(false)
})

test('tom por posição; fora da lista, apagado', () => {
  expect(accountTone(0)).toContain('--tone-blue')
  expect(accountTone(1)).toContain('--tone-magenta')
  expect(accountTone(-1)).toBe('var(--muted)')
})

describe('accountView', () => {
  const data = { accounts: [empresa, pessoal], active: empresa.dir }
  test('sem Claude na aba: a escolhida', () => {
    const v = accountView(data, null)
    expect(v.shown?.email).toBe('suporte@empresa.com')
    expect(v.differs).toBe(false)
  })
  test('Claude da aba em outra conta: mostra a dela e avisa', () => {
    const v = accountView(data, 'C:/Users/u/.claude-conta2')
    expect(v.shown?.email).toBe('eu@gmail.com')
    expect(v.shownIndex).toBe(1)
    expect(v.differs).toBe(true)
    expect(v.chosen?.email).toBe('suporte@empresa.com')
  })
  test('pasta da aba desconhecida: fica a escolhida', () => {
    expect(accountView(data, 'C:\\outra').shown?.email).toBe('suporte@empresa.com')
  })
  test('sem dados', () => {
    expect(accountView(null, null).shown).toBeNull()
  })
})

describe('accountTopic', () => {
  const two: ClaudeAccounts = {
    accounts: [acc('C:\\u\\.claude', '', 'Ana Lima'), acc('C:\\u\\.claude-2', '', 'Bia')],
    active: '',
  }

  test('separa o Claude de cada conta quando há mais de uma', () => {
    expect(accountTopic('termo', two, 'c:/u/.claude-2/')).toBe('termo · Bia')
    expect(accountTopic('termo', two, 'C:\\u\\.claude')).toBe('termo · Ana')
  })

  test('aba sem Claude ou conta única fica no projeto', () => {
    expect(accountTopic('termo', two, null)).toBe('termo')
    expect(accountTopic('termo', { accounts: [two.accounts[0]], active: '' }, 'C:\\u\\.claude')).toBe('termo')
  })
})

test('nextAccount: a seguinte, voltando ao começo; nada com uma conta ou pasta desconhecida', () => {
  const data: ClaudeAccounts = { accounts: [empresa, pessoal], active: empresa.dir }
  expect(nextAccount(data, empresa.dir)?.dir).toBe(pessoal.dir)
  expect(nextAccount(data, `${pessoal.dir}\\`)?.dir).toBe(empresa.dir)
  expect(nextAccount(data, 'C:\\outra')).toBeNull()
  expect(nextAccount({ accounts: [empresa], active: empresa.dir }, empresa.dir)).toBeNull()
  expect(nextAccount(null, empresa.dir)).toBeNull()
})
