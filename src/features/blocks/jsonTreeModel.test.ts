import { describe, expect, test } from 'bun:test'
import type { JsonValue } from './dataView'
import {
  countMatches,
  entriesOf,
  formatJson,
  highlightRange,
  jsonSummary,
  matches,
  norm,
  pathText,
  sizeText,
  typeOf,
} from './jsonTreeModel'

describe('jsonTree', () => {
  test('pathText no formato do jq', () => {
    expect(pathText([])).toBe('.')
    expect(pathText(['items', 3, 'name'])).toBe('.items[3].name')
    expect(pathText([0, 'a b'])).toBe('.[0]["a b"]')
  })

  test('typeOf', () => {
    expect([null, [], {}, 'a', 1, true].map(typeOf)).toEqual(['null', 'array', 'object', 'string', 'number', 'boolean'])
  })

  test('entriesOf: ordem original ou A→Z; listas mantêm a ordem', () => {
    expect(entriesOf({ b: 1, a: 2, a10: 3, a2: 4 }, true).map(([k]) => k)).toEqual(['a', 'a2', 'a10', 'b'])
    expect(entriesOf({ b: 1, a: 2 }, false).map(([k]) => k)).toEqual(['b', 'a'])
    expect(entriesOf(['x', 'y'], true)).toEqual([
      [0, 'x'],
      [1, 'y'],
    ])
    expect(entriesOf('x', true)).toEqual([])
  })

  test('busca: conta chaves e valores, sem acento', () => {
    const v: JsonValue = [
      { nome: 'João', cidade: 'Recife' },
      { nome: 'Ana', obs: null },
    ]
    expect(countMatches(v, norm('joao'))).toBe(1)
    expect(countMatches(v, 'nome')).toBe(2)
    expect(countMatches(v, 'null')).toBe(1)
    expect(countMatches(v, '')).toBe(0)
    expect(matches('raiz', v, 'recife')).toBe(true)
    expect(matches('raiz', v, 'xyz')).toBe(false)
  })

  test('highlightRange', () => {
    expect(highlightRange('Gwenborough', 'borough')).toEqual([4, 11])
    expect(highlightRange('São Paulo', norm('sao'))).toEqual([0, 3])
    expect(highlightRange('abc', 'z')).toBeNull()
    expect(highlightRange('abc', '')).toBeNull()
  })

  test('resumo e tamanho', () => {
    expect(jsonSummary([{ a: 1 }, { a: 2 }])).toEqual({ type: 'array', count: 2, size: '17 B' })
    expect(jsonSummary({ a: 1 })).toMatchObject({ type: 'object', count: 1 })
    expect(sizeText(1536)).toBe('1,5 KB')
    expect(sizeText(3 * 1024 * 1024)).toBe('3 MB')
  })

  test('formatJson ordena as chaves em todos os níveis', () => {
    expect(formatJson({ b: { d: 1, c: 2 }, a: [{ z: 1, y: 2 }] }, true)).toBe(
      JSON.stringify({ a: [{ y: 2, z: 1 }], b: { c: 2, d: 1 } }, null, 2),
    )
    expect(formatJson({ b: 1, a: 2 }, false)).toBe('{\n  "b": 1,\n  "a": 2\n}')
  })
})
