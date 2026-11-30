import { expect, test } from 'bun:test'
import { findSessionLinks, type SessionDirectory } from './sessionLinks'

const dir: SessionDirectory = {
  entries: [
    { sessionId: '4a8d6771-14ec-4f32-8c83-a048ffc573c0', name: 'open-finance-bank-e7', key: 6 },
    { sessionId: '214b13bd-5602-4fb3-8987-a3174739481e', name: 'termo-48', key: 1 },
    { sessionId: 'b31f2ee5-62f6-4106-bfb0-14616850f9e4', name: 'termo-68', key: null },
  ],
  openTabs: new Set([1, 2, 6, 7]),
}

const pick = (text: string) => findSessionLinks(text, dir).map((m) => [m.text, m.key])

test('aba N só vira link quando a aba existe', () => {
  expect(pick('A aba 6 terminou; a aba 9 fechou. Aba 1 espera.')).toEqual([
    ['aba 6', 6],
    ['Aba 1', 1],
  ])
})

test('id curto e nome de recado levam à aba; sessão sem aba fica sem destino', () => {
  expect(pick('sessão 4a8d6771 (open-finance-bank-e7) e termo-68 avisaram')).toEqual([
    ['4a8d6771', 6],
    ['open-finance-bank-e7', 6],
    ['termo-68', null],
  ])
  const [dead] = findSessionLinks('termo-68', dir)
  expect(dead.hint).toBe('A sessão termo-68 não tem aba aberta neste Termo')
})

test('não confunde hash do git nem pedaço de nome maior', () => {
  expect(pick('commit 199aef6c e termo-480 e xtermo-48')).toEqual([])
  // O id inteiro: só os 8 primeiros viram link (o resto do UUID não é outro link).
  expect(pick('214b13bd-5602-4fb3-8987-a3174739481e')).toEqual([['214b13bd', 1]])
})
