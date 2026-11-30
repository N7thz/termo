import { expect, test } from 'bun:test'
import type { ReviewStatus } from '../code-review/diff'
import { buildBoard, nextOverride, readChecks, type SessionPeek, type TabSummary } from './board'

const tab = (p: Partial<TabSummary> & { key: number }): TabSummary => ({
  num: p.key,
  title: `aba ${p.key}`,
  kind: 'claude',
  cwd: 'D:\\estudos\\termo',
  agent: 'idle',
  sessionId: `s${p.key}`,
  server: null,
  ...p,
})

const peek = (p: Partial<SessionPeek> = {}): SessionPeek => ({
  lastPrompt: null,
  lastPromptAt: null,
  lastReply: null,
  lastReplyAt: null,
  files: [],
  name: null,
  status: null,
  ...p,
})

const repo = (root: string, ...paths: string[]): ReviewStatus =>
  ({
    root,
    branch: 'master',
    files: paths.map((path) => ({ path, status: 'modified', staged: 'none', added: 1, removed: 0, binary: false })),
  }) as ReviewStatus

test('lê testes e tela das frases da resposta', () => {
  const r = readChecks(
    'O `bun run check` passa. Mudei a barra, mas ainda não vi o resultado na tela. O typecheck e o lint passaram.',
  )
  expect(r.tests.value).toBe('ok')
  expect(r.screen.value).toBe('no')
  expect(r.screen.why).toBe('Mudei a barra, mas ainda não vi o resultado na tela.')
  expect(readChecks('Testei na real: vi na tela o diálogo abrindo.').screen.value).toBe('ok')
  expect(readChecks('Não rodei os testes desse projeto.').tests.value).toBe('no')
  expect(readChecks('135 testes passaram, 0 falharam.').tests.value).toBe('ok')
  expect(readChecks('2 testes falharam no CI.').tests.value).toBe('no')
  expect(readChecks('Feito.').tests.value).toBeNull()
  expect(readChecks(null).screen.value).toBeNull()
})

test('arquivo sem commit editado por duas abas vira conflito nas duas e sobe para Pede atenção', () => {
  const root = 'D:\\estudos\\open-finance-bank'
  const file = `${root}\\src\\app\\dropzone.tsx`
  const board = buildBoard({
    tabs: [
      tab({ key: 1, cwd: root }),
      tab({ key: 6, cwd: root, agent: 'working' }),
      tab({ key: 7, cwd: root, kind: 'shell', agent: null, sessionId: null, server: 'No ar · :3000' }),
    ],
    repos: { [root]: repo(root, 'src/app/dropzone.tsx', 'src/lib/inbox.ts') },
    coord: { s6: { task: 'extratos por email', last: 5 } },
    peeks: {
      s1: peek({ files: [file], lastReply: 'Pronto.' }),
      s6: peek({ files: [file, `${root}\\src\\lib\\inbox.ts`, `${root}\\README.md`] }),
    },
  })
  expect(board.attention.map((c) => c.tab.num)).toEqual([6, 1])
  const six = board.attention[0]
  expect(six.task).toBe('extratos por email')
  // README.md não está sem commit: fica de fora.
  expect(six.pending).toEqual(['src/app/dropzone.tsx', 'src/lib/inbox.ts'])
  expect(six.shared).toEqual([{ path: 'src/app/dropzone.tsx', others: [1] }])
  expect(board.attention[1].attention).toContain('1 arquivo em comum com outra aba')
  expect(board.plain.map((t) => t.num)).toEqual([7])
})

test('git sem resposta deixa o commit desconhecido, sem inventar zero', () => {
  const board = buildBoard({
    tabs: [tab({ key: 2 })],
    repos: {},
    coord: null,
    peeks: { s2: peek({ files: ['D:\\estudos\\termo\\a.ts'] }) },
  })
  expect(board.groups[0].cards[0].pending).toBeNull()
})

test('pronta e não vista na tela pede atenção; correção à mão vence a leitura', () => {
  const input = {
    tabs: [tab({ key: 3, agent: 'done' })],
    repos: { 'D:\\estudos\\termo': repo('D:\\estudos\\termo') },
    coord: null,
    peeks: { s3: peek({ lastReply: 'Não abri o app para conferir.' }) },
  }
  const before = buildBoard(input).attention[0]
  expect(before.ready).toBe('ok')
  expect(before.screen).toMatchObject({ value: 'no', manual: false })
  expect(before.attention).toEqual(['pronta, mas ninguém viu na tela'])
  const after = buildBoard({ ...input, overrides: { s3: { screen: 'ok' } } })
  expect(after.attention).toEqual([])
  expect(after.groups[0].cards[0].screen).toMatchObject({ value: 'ok', manual: true, why: 'marcado por você' })
})

test('esperando você vem antes de tudo e a tarefa cai no último pedido sem coord', () => {
  const board = buildBoard({
    tabs: [tab({ key: 4, agent: 'working' }), tab({ key: 5, agent: 'waiting' })],
    repos: {},
    coord: null,
    peeks: { s5: peek({ lastPrompt: 'conserta o dialog\ne adiciona scroll' }) },
  })
  expect(board.attention.map((c) => c.tab.num)).toEqual([5])
  expect(board.attention[0].task).toBe('conserta o dialog')
  expect(board.groups[0].cards[0].task).toBe('')
})

test('clicar no selo alterna lido → feito → não → lido', () => {
  expect(nextOverride({ value: null, why: null, manual: false })).toBe('ok')
  expect(nextOverride({ value: 'ok', why: 'x', manual: false })).toBe('no')
  expect(nextOverride({ value: 'ok', why: null, manual: true })).toBe('no')
  expect(nextOverride({ value: 'no', why: null, manual: true })).toBeUndefined()
})
