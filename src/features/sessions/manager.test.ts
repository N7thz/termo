import { expect, test } from 'bun:test'
import { isManagerLaunch, openManagerKey, recadoPrompt } from './manager'

const manager = { args: ['--agent', 'sessoes', 'oi'] }

test('reconhece o Gerente só se a aba dele ainda está aberta', () => {
  expect(isManagerLaunch(manager)).toBe(true)
  expect(isManagerLaunch({ args: ['--agent', 'outro'] })).toBe(false)
  const launches = new Map([[3, manager]])
  expect(openManagerKey(launches, [{ key: 3 }])).toBe(3)
  expect(openManagerKey(launches, [{ key: 4 }])).toBeNull()
})

test('o recado vai numa linha só', () => {
  expect(recadoPrompt('api', 'um\n  dois')).toContain('Recado: um dois')
})
