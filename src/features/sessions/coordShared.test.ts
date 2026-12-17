import { expect, mock, test } from 'bun:test'

let calls = 0
let fail = false
mock.module('../../lib/ipc', () => ({
  ipc: {
    coordAgents: () => {
      calls++
      return fail ? Promise.reject(new Error('fora do ar')) : Promise.resolve({ n: calls })
    },
  },
}))
const { coordAgentsShared } = await import('./coordShared')

test('reaproveita a resposta recente e consulta de novo depois de 5 s', async () => {
  const a = coordAgentsShared(1_000)
  expect(coordAgentsShared(3_000)).toBe(a)
  expect(calls).toBe(1)
  await coordAgentsShared(7_000)
  expect(calls).toBe(2)
})

test('falha não fica guardada', async () => {
  fail = true
  await coordAgentsShared(100_000).catch(() => {})
  fail = false
  await coordAgentsShared(100_001)
  expect(calls).toBe(4)
})
