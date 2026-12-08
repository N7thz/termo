import { describe, expect, test } from 'bun:test'
import { continuePrompt, type Handoff, replyReady, SUMMARY_PROMPT } from './handoff'

const h = (o: Partial<Handoff> = {}): Handoff => ({
  transcript: 'C:/Users/u/.claude/projects/D--x/abc.jsonl',
  accountDir: 'C:/Users/u/.claude',
  cwd: 'D:/x',
  state: 'done',
  lastReply: 'resumo',
  lastReplyAt: '2026-12-07T22:00:10.000Z',
  ...o,
})

describe('continuePrompt', () => {
  test('sem resumo: a conta nova lê o histórico', () => {
    const p = continuePrompt(h(), null)
    expect(p).toContain('abc.jsonl')
    expect(p).toContain('resuma')
    expect(p).not.toContain('\n')
  })
  test('com resumo: vai inteiro, e o histórico como apoio', () => {
    const p = continuePrompt(h(), '  objetivo X\n- feito Y  ')
    expect(p).toContain('objetivo X\n- feito Y')
    expect(p).toContain('abc.jsonl')
  })
})

test('o pedido de resumo é uma linha só', () => {
  expect(SUMMARY_PROMPT).not.toContain('\n')
})

describe('replyReady', () => {
  const sent = Date.parse('2026-12-07T22:00:00.000Z')
  const before = '2026-12-07T21:50:00.000Z'
  test('resposta nova com o turno terminado', () => {
    expect(replyReady(h(), before, sent)).toBe('resumo')
  })
  test('ainda trabalhando ou a mesma resposta de antes: espera', () => {
    expect(replyReady(h({ state: 'thinking' }), before, sent)).toBeNull()
    expect(replyReady(h({ lastReplyAt: before }), before, sent)).toBeNull()
    expect(replyReady(null, before, sent)).toBeNull()
  })
  test('resposta mais velha que o pedido não conta', () => {
    expect(replyReady(h({ lastReplyAt: '2026-12-07T21:55:00.000Z' }), null, sent)).toBeNull()
  })
})
