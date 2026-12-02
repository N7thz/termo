import { describe, expect, test } from 'bun:test'
import { afterKey, afterSeen, needsAttention, withAgentState } from './agentState'

describe('estado do Claude por aba', () => {
  test('off tira a aba do mapa', () => {
    const a = withAgentState(new Map(), 1, 'working')
    expect(a.get(1)).toBe('working')
    const b = withAgentState(a, 1, 'off')
    expect(b.has(1)).toBe(false)
    expect(a.get(1)).toBe('working')
  })

  test('ver a aba só limpa o "terminou"', () => {
    expect(afterSeen('done')).toBe('idle')
    expect(afterSeen('blocked')).toBe('blocked')
    expect(afterSeen(undefined)).toBeUndefined()
  })

  test('pedem atenção: permissão, pergunta e fim', () => {
    expect(needsAttention('blocked')).toBe(true)
    expect(needsAttention('waiting')).toBe(true)
    expect(needsAttention('idle')).toBe(false)
    expect(needsAttention('done')).toBe(true)
    expect(needsAttention('working')).toBe(false)
    expect(needsAttention(undefined)).toBe(false)
  })

  test('Enter ou número no pedido de permissão: a ferramenta passa a rodar', () => {
    expect(afterKey('blocked', '\r')).toBe('working')
    expect(afterKey('blocked', '1')).toBe('working')
    // Setas só andam pelas opções.
    expect(afterKey('blocked', '\x1b[B')).toBeNull()
    expect(afterKey('blocked', 'a')).toBeNull()
    expect(afterKey('thinking', '\r')).toBeNull()
  })

  test('Esc interrompe o turno: o Claude fica parado', () => {
    for (const s of ['thinking', 'working', 'blocked', 'waiting'] as const) expect(afterKey(s, '\x1b')).toBe('idle')
    expect(afterKey('done', '\x1b')).toBeNull()
    expect(afterKey('idle', '\x1b')).toBeNull()
    expect(afterKey(null, '\x1b')).toBeNull()
  })
})
