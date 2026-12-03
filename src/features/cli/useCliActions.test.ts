import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { TerminalActions } from '../context-menu/types'
import type { Tab, TabsState } from '../tabs/tabs'
import { viewerStore } from '../viewer/store'
import type { CliReply, CliRequest } from './cli'
import { type CliContext, cliQueue } from './useCliActions'

const tab = (key: number, label?: string) => ({ key, kind: 'shell', profile: 'p', label }) as Tab

/** Contexto com as abas 1 e 2 (`api`); `log` guarda o que foi pedido à interface, na ordem. */
function setup(extra: Partial<CliContext> = {}) {
  const log: string[] = []
  const replies: [number, CliReply & { hold?: boolean }][] = []
  const state = { tabs: [tab(1), tab(2, 'api')], active: 1, nextKey: 3 } as TabsState
  const actions = (key: number) =>
    ({
      sendText: (text: string) => log.push(`send ${key} ${text}`),
      pasteText: (text: string) => log.push(`paste ${key} ${text}`),
    }) as unknown as TerminalActions
  const ctx = {
    state: () => state,
    tabCwd: () => null,
    tabName: (key: number) => state.tabs.find((t) => t.key === key)?.label ?? 'pwsh',
    actions,
    activate: (key: number) => log.push(`activate ${key}`),
    close: (key: number) => log.push(`close ${key}`),
    ...extra,
  } as CliContext
  const run = cliQueue(
    () => ctx,
    async (id, r) => void replies.push([id, r]),
  )
  return { log, replies, state, run }
}

const send = (id: number, to: string | null, text: string, enter = true): CliRequest => ({
  id,
  type: 'send',
  tab: to,
  text,
  enter,
})
const done = { ok: true, output: '', error: '' }
const failed = (error: string) => ({ ok: false, output: '', error })

describe('pedidos do termo', () => {
  test('send escreve na aba pelo número ou nome; --no-enter cola', async () => {
    const t = setup()
    t.run(send(1, '2', 'ls'))
    t.run(send(2, 'API', 'cd x', false))
    await t.run(send(3, null, 'pwd'))
    expect(t.log).toEqual(['send 2 ls', 'paste 2 cd x', 'send 1 pwd'])
    expect(t.replies).toEqual([
      [1, done],
      [2, done],
      [3, done],
    ])
  })

  test('aba que não existe é erro e nada é escrito', async () => {
    const t = setup()
    await t.run(send(1, '9', 'ls'))
    expect(t.log).toEqual([])
    expect(t.replies).toEqual([[1, failed('aba 9 não existe (veja termo tabs)')]])
  })

  test('aba que não aceita texto é erro', async () => {
    const t = setup({ actions: () => undefined })
    await t.run(send(1, '2', 'ls'))
    expect(t.replies).toEqual([[1, failed('a aba 2 não aceita texto')]])
  })

  test('erro ao executar vira resposta e a fila continua', async () => {
    const t = setup({
      close: () => {
        throw new Error('quebrou')
      },
    })
    t.run({ id: 1, type: 'close', tab: '2' })
    await t.run(send(2, '2', 'ls'))
    expect(t.replies).toEqual([
      [1, failed('Error: quebrou')],
      [2, done],
    ])
  })
})

describe('fila serial', () => {
  const real = globalThis.requestAnimationFrame
  beforeAll(() => {
    globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(0), 1) as unknown as number
  })
  afterAll(() => {
    globalThis.requestAnimationFrame = real
  })

  test('o pedido seguinte espera a aba nova entrar no estado', async () => {
    const t = setup({
      openShell: () => {
        setTimeout(() => {
          t.log.push('aba 3 aberta')
          t.state.tabs.push(tab(3))
          t.state.nextKey = 4
        }, 20)
      },
    })
    t.run({ id: 1, type: 'run', cwd: 'D:/x', command: 'bun dev', split: false })
    await t.run(send(2, '3', 'oi'))
    expect(t.log).toEqual(['aba 3 aberta', 'send 3 oi'])
    expect(t.replies).toEqual([
      [1, { ok: true, output: 'aba 3', error: '' }],
      [2, done],
    ])
  })

  test('edit --wait avisa com hold, não prende a fila e responde quando o editor fecha', async () => {
    const t = setup()
    t.run({ id: 1, type: 'edit', path: 'D:/x/a.txt', wait: true })
    await t.run(send(2, '2', 'ls'))
    expect(t.replies).toEqual([
      [1, { ...done, hold: true }],
      [2, done],
    ])
    const entry = viewerStore.get().at(-1)
    if (entry?.screen.kind !== 'edit') throw new Error('o editor não abriu')
    entry.screen.done?.('descartado')
    viewerStore.close(entry.id)
    await Bun.sleep(0)
    expect(t.replies.at(-1)).toEqual([1, failed('descartado')])
  })
})
