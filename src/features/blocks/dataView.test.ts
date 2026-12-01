import { describe, expect, test } from 'bun:test'
import { detectData, sortRows, splitDelimited, tableToCsv } from './dataView'

describe('detectData', () => {
  test('JSON objeto e lista de objetos', () => {
    expect(detectData('{"a": 1, "b": [1, 2]}')).toMatchObject({ kind: 'json', table: null })
    const v = detectData('[{"name":"a","n":1},{"name":"b","extra":true}]')
    expect(v?.kind).toBe('json')
    if (v?.kind !== 'json') return
    expect(v.table).toEqual({
      columns: ['name', 'n', 'extra'],
      rows: [
        ['a', '1', ''],
        ['b', '', 'true'],
      ],
    })
  })

  test('JSON por linha', () => {
    const v = detectData('{"level":"info","msg":"a"}\n{"level":"error","msg":"b"}')
    expect(v?.kind).toBe('json')
    if (v?.kind === 'json') expect(v.table?.rows).toHaveLength(2)
  })

  test('tabela do PowerShell', () => {
    const out = ['', 'Name     Id   CPU', '----     --   ---', 'pwsh   1234  2,50', 'code     99 10,00', ''].join('\n')
    expect(detectData(out)).toEqual({
      kind: 'table',
      source: 'powershell',
      table: {
        columns: ['Name', 'Id', 'CPU'],
        rows: [
          ['pwsh', '1234', '2,50'],
          ['code', '99', '10,00'],
        ],
      },
    })
  })

  test('CSV com aspas, TSV e ponto e vírgula', () => {
    expect(detectData('nome,cidade\n"Silva, J",Recife\nAna,"Rio ""RJ"""')).toMatchObject({
      kind: 'table',
      source: 'csv',
      table: {
        rows: [
          ['Silva, J', 'Recife'],
          ['Ana', 'Rio "RJ"'],
        ],
      },
    })
    expect(detectData('a\tb\n1\t2')).toMatchObject({ source: 'tsv' })
    expect(detectData('a;b\n1;2')).toMatchObject({ source: 'csv', table: { columns: ['a', 'b'] } })
  })

  test('texto comum não vira dado', () => {
    expect(detectData('Olá, tudo bem?\nSim, e você, como vai?')).toBeNull()
    expect(detectData('[]')).toBeNull()
    expect(detectData('{ não é json }')).toBeNull()
    expect(detectData('uma linha só, com vírgula')).toBeNull()
  })
})

test('splitDelimited', () => {
  expect(splitDelimited('a,"b,c",d', ',')).toEqual(['a', 'b,c', 'd'])
})

test('sortRows: números (pt-BR e en) e texto', () => {
  const rows = [
    ['b', '10,5'],
    ['a', '2'],
    ['c', '1.000,0'],
  ]
  expect(sortRows(rows, 1, 'asc').map((r) => r[0])).toEqual(['a', 'b', 'c'])
  expect(sortRows(rows, 0, 'desc').map((r) => r[0])).toEqual(['c', 'b', 'a'])
})

test('tableToCsv escapa', () => {
  expect(tableToCsv({ columns: ['a', 'b'], rows: [['x,y', 'z"']] })).toBe('a,b\n"x,y","z"""')
})
