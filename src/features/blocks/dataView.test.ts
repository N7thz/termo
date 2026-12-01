import { describe, expect, test } from 'bun:test'
import { dataLabel, detectData, sortRows, splitDelimited, splitHttpResponse, statusTone, tableToCsv } from './dataView'

describe('resposta HTTP (HTTPie, curl -i)', () => {
  const httpie = [
    'HTTP/1.1 201 Created',
    'Content-Type: application/json',
    'X-Request-Id: abc:123',
    '',
    '{',
    '    "id": 7,',
    '    "itens": [{"n": "a"}, {"n": "b"}]',
    '}',
  ].join('\n')

  test('cabeçalhos separados do corpo JSON', () => {
    const v = detectData(httpie)
    expect(v).toMatchObject({ kind: 'json', value: { id: 7 } })
    expect(v?.http).toEqual({
      version: 'HTTP/1.1',
      status: 201,
      reason: 'Created',
      headers: [
        ['Content-Type', 'application/json'],
        ['X-Request-Id', 'abc:123'],
      ],
    })
    expect(v && dataLabel(v)).toBe('Ver a resposta 201 Created')
  })

  test('http -v: o pedido vem antes e a resposta é a última', () => {
    const out = [
      'POST /x HTTP/1.1',
      'Host: a',
      '',
      '{"a": 1}',
      '',
      '',
      'HTTP/1.1 404 Not Found',
      'Server: x',
      '',
      '[{"e":1}]',
    ].join('\r\n')
    const v = detectData(out)
    expect(v?.http?.status).toBe(404)
    expect(v).toMatchObject({ kind: 'json', table: { columns: ['e'] } })
  })

  test('curl -i com 100 Continue e HTTP/2 sem motivo', () => {
    const r = splitHttpResponse('HTTP/1.1 100 Continue\n\nHTTP/2 200\ncontent-type: text/csv\n\na,b\n1,2')
    expect(r?.response).toMatchObject({ version: 'HTTP/2', status: 200, reason: '' })
    expect(r?.body).toBe('a,b\n1,2')
    expect(detectData('HTTP/2 200\ncontent-type: text/csv\n\na,b\n1,2')).toMatchObject({
      kind: 'table',
      source: 'csv',
      http: { status: 200 },
    })
  })

  test('corpo que não é dado: os cabeçalhos viram a tabela', () => {
    const v = detectData('HTTP/1.1 502 Bad Gateway\nContent-Type: text/html\n\n<html>erro</html>')
    expect(v).toMatchObject({ kind: 'table', source: 'http', table: { columns: ['Cabeçalho', 'Valor'] } })
    expect(v?.http?.status).toBe(502)
    expect(detectData('HTTP/1.1 204 No Content\nDate: hoje')).toMatchObject({ source: 'http' })
  })

  test('texto que só cita uma linha de status não é resposta', () => {
    expect(splitHttpResponse('log: HTTP/1.1 200 OK')).toBeNull()
    expect(detectData('HTTP/1.1 200 OK\nisto não é cabeçalho\n\n{"a":1}')).toBeNull()
    expect(splitHttpResponse('veja abaixo\nHTTP/1.1 200 OK\nA: b')).toBeNull()
  })

  test('faixas do status', () => {
    expect([101, 200, 301, 404, 503].map(statusTone)).toEqual(['info', 'ok', 'redirect', 'client', 'server'])
  })
})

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
