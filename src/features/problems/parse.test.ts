import { describe, expect, test } from 'bun:test'
import { parseProblems, problemsSummary } from './parse'

describe('parseProblems', () => {
  test('tsc clássico e pretty', () => {
    const p = parseProblems([
      "src/App.tsx(12,5): error TS2322: Type 'string' is not assignable to type 'number'.",
      'src/lib/ipc.ts:3:10 - error TS2304: Cannot find name "x".',
      '',
      'Found 2 errors in 2 files.',
    ])
    expect(p).toHaveLength(2)
    expect(p[0]).toMatchObject({ severity: 'error', file: 'src/App.tsx', line: 12, column: 5, code: 'TS2322', row: 0 })
    expect(p[1]).toMatchObject({ file: 'src/lib/ipc.ts', line: 3, column: 10, code: 'TS2304', row: 1 })
  })

  test('rustc com a seta na linha de baixo e sem os resumos do cargo', () => {
    const p = parseProblems([
      '   Compiling termo v0.2.5',
      'warning: unused variable: `x`',
      ' --> src\\main.rs:4:9',
      '  |',
      'error[E0308]: mismatched types',
      '  --> src/lib.rs:10:5',
      'warning: `termo` (lib) generated 1 warning',
      'error: could not compile `termo` (lib) due to 1 previous error',
    ])
    expect(p).toHaveLength(2)
    expect(p[0]).toMatchObject({ severity: 'warning', file: 'src\\main.rs', line: 4, column: 9, row: 1 })
    expect(p[1]).toMatchObject({ severity: 'error', code: 'E0308', file: 'src/lib.rs', line: 10, row: 4 })
  })

  test('gcc e eslint unix', () => {
    const p = parseProblems([
      'main.c:3:5: error: expected ";" before "}" token',
      'C:\\proj\\a.js:7:1: warning: Unexpected console statement [no-console]',
    ])
    expect(p[0]).toMatchObject({ severity: 'error', file: 'main.c', line: 3, column: 5 })
    expect(p[1]).toMatchObject({ severity: 'warning', file: 'C:\\proj\\a.js', line: 7, code: 'no-console' })
  })

  test('eslint stylish', () => {
    const p = parseProblems([
      'D:\\proj\\src\\a.ts',
      "  3:7   error    'x' is assigned a value but never used  no-unused-vars",
      '  10:1  warning  Unexpected console statement           no-console',
      '',
      '✖ 2 problems (1 error, 1 warning)',
    ])
    expect(p).toHaveLength(2)
    expect(p[0]).toMatchObject({ file: 'D:\\proj\\src\\a.ts', line: 3, column: 7, code: 'no-unused-vars', row: 1 })
    expect(p[1]).toMatchObject({ severity: 'warning', line: 10, code: 'no-console' })
  })

  test('biome', () => {
    const p = parseProblems([
      'src/a.ts:3:5 lint/style/useConst  FIXABLE  ━━━━━━━━━━━━━━',
      '',
      '  × This let declares a variable that is only assigned once.',
    ])
    expect(p).toEqual([
      {
        severity: 'error',
        message: 'This let declares a variable that is only assigned once.',
        file: 'src/a.ts',
        line: 3,
        column: 5,
        code: 'lint/style/useConst',
        row: 0,
      },
    ])
  })

  test('traceback do Python fica no último quadro', () => {
    const p = parseProblems([
      'Traceback (most recent call last):',
      '  File "main.py", line 3, in <module>',
      '    f()',
      '  File "lib/util.py", line 8, in f',
      '    raise ValueError("ruim")',
      'ValueError: ruim',
    ])
    expect(p).toEqual([{ severity: 'error', message: 'ValueError: ruim', file: 'lib/util.py', line: 8, row: 5 }])
  })

  test('pilha do Node pula node_modules', () => {
    const p = parseProblems([
      "TypeError: Cannot read properties of undefined (reading 'x')",
      '    at run (D:\\proj\\node_modules\\lib\\index.js:1:1)',
      '    at main (D:\\proj\\src\\index.js:12:3)',
      '    at node:internal/main:5:1',
    ])
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ file: 'D:\\proj\\src\\index.js', line: 12, column: 3 })
  })

  test('go só conta quando o comando falhou', () => {
    const lines = ['# app', './main.go:5:2: undefined: x']
    expect(parseProblems(lines, false)).toEqual([])
    expect(parseProblems(lines, true)[0]).toMatchObject({ file: './main.go', line: 5, message: 'undefined: x' })
  })

  test('tira as cores ANSI e ignora texto comum', () => {
    expect(parseProblems(['\x1b[31merror\x1b[0m[E0425]: cannot find value', 'tudo certo'])[0]).toMatchObject({
      code: 'E0425',
    })
    expect(parseProblems(['an error occurred somewhere', 'warning signs', 'http://x.com:80/a.ts'])).toEqual([])
  })
})

test('problemsSummary', () => {
  expect(problemsSummary(0, 0)).toBe('Sem problemas')
  expect(problemsSummary(1, 2)).toBe('1 erro · 2 avisos')
})
