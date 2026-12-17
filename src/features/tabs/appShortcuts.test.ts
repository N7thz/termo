import { expect, test } from 'bun:test'
import type { Profile } from '../../shared/types'
import { type AppShortcutContext, runAppShortcut } from './appShortcuts'

const profiles = [{ id: 'a' }, { id: 'b' }, { id: 'c' }] as unknown as Profile[]

function ctx() {
  const calls: unknown[][] = []
  const rec =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args])
    }
  const c = new Proxy({ profiles, profile: profiles[0] } as unknown as AppShortcutContext, {
    get: (target, key: string) => (key in target ? target[key as keyof AppShortcutContext] : rec(key)),
  })
  return { c, calls }
}

test('painel, ação da aba e aba pela posição', () => {
  const { c, calls } = ctx()
  runAppShortcut('focus-up', c)
  runAppShortcut('split-down', c)
  runAppShortcut('tab-3' as never, c)
  runAppShortcut('last-tab', c)
  expect(calls).toEqual([
    ['focusPane', 'up'],
    ['tabAction', 'split-new-down'],
    ['activateAt', 2],
    ['activateAt', -1],
  ])
})

test('perfis: anterior volta ao último, e pelo número', () => {
  const { c, calls } = ctx()
  runAppShortcut('prev-profile', c)
  runAppShortcut('next-profile', c)
  runAppShortcut('profile-3' as never, c)
  expect(calls).toEqual([
    ['switchProfile', 'c'],
    ['switchProfile', 'b'],
    ['switchProfile', 'c'],
  ])
})
