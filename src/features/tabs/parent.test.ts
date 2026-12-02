import { describe, expect, test } from 'bun:test'
import { initialTabs, restore, snapshot, tabsReducer } from './tabs'

const open = (parent?: number) => ({ type: 'open' as const, kind: 'shell' as const, title: 'shell', parent })

describe('aba mãe', () => {
  test('a aba aberta por outra guarda a mãe; chave futura não vale', () => {
    let s = tabsReducer(initialTabs, open())
    s = tabsReducer(s, open(s.tabs[0].key))
    s = tabsReducer(s, open(99))
    expect(s.tabs.map((t) => t.parent)).toEqual([undefined, s.tabs[0].key, undefined])
  })

  test('volta da sessão salva com as chaves novas; mãe fechada some', () => {
    let s = tabsReducer(initialTabs, open())
    s = tabsReducer(s, open())
    s = tabsReducer(s, open(s.tabs[1].key))
    s = tabsReducer(s, open(s.tabs[0].key))
    s = tabsReducer(s, { type: 'close', key: s.tabs[0].key })
    const back = restore(snapshot(s, () => undefined))
    expect(back.tabs.map((t) => t.parent)).toEqual([undefined, back.tabs[0].key, undefined])
  })
})
