import { describe, expect, test } from 'bun:test'
import {
  classifyLine,
  compileRules,
  diffLine,
  errorBlock,
  errorInfo,
  errorSearchUrl,
  type FrameState,
  findCustom,
  findLinks,
  findTokens,
  findTriggers,
  folderLength,
  isValidRulePattern,
  pathFromSelection,
  stackFrame,
  TRIGGER_INTERVAL_MS,
  triggerGate,
} from './matchers'

const kinds = (line: string) => findLinks(line).map((m) => `${m.kind}:${m.text}`)

describe('pathFromSelection', () => {
  test('nome com espaço que a detecção automática corta', () => {
    expect(pathFromSelection('  meu arquivo lorem.pdf ')).toEqual({ path: 'meu arquivo lorem.pdf' })
  })

  test('tira aspas, crases, parênteses, @ e a pontuação do fim', () => {
    expect(pathFromSelection('"notas da reunião.md".')).toEqual({ path: 'notas da reunião.md' })
    expect(pathFromSelection('(`docs/a b.txt`),')).toEqual({ path: 'docs/a b.txt' })
    expect(pathFromSelection('@Downloads/plano final.xlsx')).toEqual({ path: 'Downloads/plano final.xlsx' })
    // Aspas só de um lado ficam: podem ser parte do nome.
    expect(pathFromSelection("it's.txt")).toEqual({ path: "it's.txt" })
  })

  test('posição no fim vira linha e coluna; a unidade não', () => {
    expect(pathFromSelection('src/a b.ts:12:3')).toEqual({ path: 'src/a b.ts', line: 12, column: 3 })
    expect(pathFromSelection('x y.ts(4,2)')).toEqual({ path: 'x y.ts', line: 4, column: 2 })
    expect(pathFromSelection('C:\\a b\\c.pdf')).toEqual({ path: 'C:\\a b\\c.pdf' })
  })

  test('vazio, várias linhas e URL não são caminho', () => {
    expect(pathFromSelection('  ')).toBeNull()
    expect(pathFromSelection('a.txt\nb.txt')).toBeNull()
    expect(pathFromSelection('https://x.com/a.pdf')).toBeNull()
  })
})

describe('findLinks: arquivos', () => {
  test('caminho com linha e coluna (TypeScript, Biome, Rust)', () => {
    const [m] = findLinks('src/App.tsx:42:10 - error TS2322')
    expect(m).toMatchObject({ kind: 'file', path: 'src/App.tsx', line: 42, column: 10, start: 0, end: 17 })
  })

  test('formato (linha,coluna) do tsc', () => {
    const [m] = findLinks('src/features/x.ts(12,5): error TS1005')
    expect(m).toMatchObject({ path: 'src/features/x.ts', line: 12, column: 5 })
  })

  test('caminho do Windows e relativo', () => {
    expect(findLinks(String.raw`  --> C:\proj\src\main.rs:7:3`)[0]).toMatchObject({
      path: String.raw`C:\proj\src\main.rs`,
      line: 7,
      column: 3,
    })
    expect(findLinks('veja ../docs/README.md')[0]).toMatchObject({ path: '../docs/README.md', line: undefined })
  })

  test('caminho do Windows com espaço e acento nas pastas e no nome', () => {
    const line = String.raw`  C:\Users\PC\Downloads\APRECIACAO DE MAQUINAS\03 - Placas\Placas_identificacao_NR-12_novas_Acougue.pdf`
    expect(findLinks(line)).toMatchObject([
      {
        path: String.raw`C:\Users\PC\Downloads\APRECIACAO DE MAQUINAS\03 - Placas\Placas_identificacao_NR-12_novas_Acougue.pdf`,
        start: 2,
      },
    ])
    // String comum, não String.raw: o Bun troca o acento por \u00C1 dentro de String.raw.
    expect(findLinks('salvo em C:\\Users\\PC\\Área de Trabalho\\relatório final.docx:3')[0]).toMatchObject({
      path: 'C:\\Users\\PC\\Área de Trabalho\\relatório final.docx',
      line: 3,
    })
    // Dois caminhos na mesma linha não se juntam, e a frase depois do caminho fica de fora.
    expect(kinds(String.raw`de C:\a b\x.pdf para D:\c\y.md, feito`)).toEqual([
      String.raw`file:C:\a b\x.pdf`,
      String.raw`file:D:\c\y.md`,
    ])
    expect(kinds(String.raw`limpei C:\temp\ e depois abri notas.txt`)).toEqual(['file:notas.txt'])
  })

  test('erros do rustc, da pilha do Node e do Biome', () => {
    expect(findLinks('  --> src-tauri/src/lib.rs:552:8')[0]).toMatchObject({
      path: 'src-tauri/src/lib.rs',
      line: 552,
      column: 8,
    })
    expect(findLinks(String.raw`    at Object.<anonymous> (D:\x\y.js:5:10)`)[0]).toMatchObject({
      path: String.raw`D:\x\y.js`,
      line: 5,
      column: 10,
    })
    expect(findLinks('./src/App.tsx:3:1 lint/style/useConst')[0]).toMatchObject({
      path: './src/App.tsx',
      line: 3,
      column: 1,
    })
  })

  test('menção @ do Claude Code e documentos', () => {
    expect(findLinks('❯ @Downloads/riscos/RESUMO.pdf')[0]).toMatchObject({
      path: 'Downloads/riscos/RESUMO.pdf',
      text: 'Downloads/riscos/RESUMO.pdf',
      start: 3,
    })
    expect(findLinks('veja dados.xlsx e foto.jpeg')).toHaveLength(2)
    expect(kinds('nathan@gmail.com')).toEqual([])
  })

  test('sem extensão conhecida não vira link', () => {
    expect(kinds('a/b c/d foo.bar1')).toEqual([])
  })

  test('não pega arquivo dentro de URL', () => {
    expect(kinds('https://github.com/x/y/blob/main/src/a.ts')).toEqual([])
  })
})

describe('findLinks: rede e hashes', () => {
  test('endereço com porta', () => {
    expect(kinds('Local: http://localhost:1420/ e 127.0.0.1:4747')).toEqual(['address:127.0.0.1:4747'])
    expect(kinds('ouvindo em localhost:3000')).toEqual(['address:localhost:3000'])
  })

  test('IP solto', () => {
    expect(kinds('gateway 192.168.0.1 ok')).toEqual(['ip:192.168.0.1'])
    expect(kinds('versão 1.2.3.4.5')).toEqual([])
  })

  test('hash do git', () => {
    expect(kinds('f54ff89 feat: um card por banco')).toEqual(['hash:f54ff89'])
    expect(kinds('commit 8520e9fa1b2c3d4e5f60718293a4b5c6d7e8f901')).toEqual([
      'hash:8520e9fa1b2c3d4e5f60718293a4b5c6d7e8f901',
    ])
  })

  test('números e palavras hex não são hash', () => {
    expect(kinds('1234567 deadbeef facade')).toEqual([])
  })
})

describe('classifyLine', () => {
  test('erros', () => {
    for (const l of ['error TS2322: Type', '✖ 3 problems', 'Test FAILED', "thread 'main' panicked", 'npm ERR! code 1'])
      expect(classifyLine(l)).toBe('error')
  })

  test('avisos', () => {
    for (const l of ['warning: unused variable', 'Aviso: pasta vazia', '⚠ deprecated API'])
      expect(classifyLine(l)).toBe('warning')
  })

  test('resumos sem problema não contam', () => {
    for (const l of ['Found 0 errors.', 'no warnings', 'sem erros', 'errors: 0', '0 fail', ''])
      expect(classifyLine(l)).toBeNull()
  })

  test('palavras parecidas não contam', () => {
    expect(classifyLine('errorHandler.ts compilado')).toBeNull()
    expect(classifyLine('error-boundary pronto')).toBeNull()
  })

  test('erro vence aviso', () => {
    expect(classifyLine('warning: x; error: y')).toBe('error')
  })
})

describe('regras próprias', () => {
  test('compila só as válidas', () => {
    const rules = compileRules([
      { pattern: 'TODO|FIXME', color: '#ffaa00' },
      { pattern: '(', color: '#ffffff' },
      { pattern: 'x', color: 'red' },
    ])
    expect(rules).toHaveLength(1)
  })

  test('acha trechos sem sobreposição', () => {
    const rules = compileRules([
      { pattern: 'TODO', color: '#ffaa00' },
      { pattern: 'TO', color: '#00ff00' },
    ])
    expect(findCustom('TODO e todo', rules)).toEqual([
      { start: 0, end: 4, color: '#ffaa00' },
      { start: 7, end: 11, color: '#ffaa00' },
    ])
  })

  test('isValidRulePattern', () => {
    expect(isValidRulePattern('ab+c')).toBe(true)
    expect(isValidRulePattern('[')).toBe(false)
    expect(isValidRulePattern('')).toBe(false)
  })
})

describe('findTokens', () => {
  const all = { logLevels: true, timestamps: true, uuids: true }
  const show = (line: string, on = all) => findTokens(line, on).map((t) => `${t.kind}:${line.slice(t.start, t.end)}`)

  test('níveis de log em maiúsculas e entre colchetes', () => {
    expect(show('2026-11-22T14:05:09Z INFO servidor pronto')).toEqual([
      'timestamp:2026-11-22T14:05:09Z',
      'level-info:INFO',
    ])
    expect(show('[warn] cache frio; [Error] falhou')).toEqual(['level-warning:[warn]', 'level-error:[Error]'])
    expect(show('FATAL e DEBUG e TRACE')).toEqual(['level-error:FATAL', 'level-debug:DEBUG', 'level-debug:TRACE'])
  })

  test('palavras comuns em minúsculas não viram nível', () => {
    expect(show('more info about the error here')).toEqual([])
    expect(show('INFORMATION e ERRORS não contam')).toEqual([])
  })

  test('datas, horas e UUID', () => {
    expect(show('em 22/11/2026 14:05 às 09:30:01.5')).toEqual(['timestamp:22/11/2026 14:05', 'timestamp:09:30:01.5'])
    expect(show('id 3f2b8c1e-9a4d-4e7f-b1c2-0d9e8f7a6b5c ok')).toEqual(['uuid:3f2b8c1e-9a4d-4e7f-b1c2-0d9e8f7a6b5c'])
  })

  test('respeita as opções desligadas', () => {
    expect(show('INFO 10:00:00', { logLevels: false, timestamps: true, uuids: true })).toEqual(['timestamp:10:00:00'])
    expect(show('INFO 10:00:00', { logLevels: true, timestamps: false, uuids: false })).toEqual(['level-info:INFO'])
  })

  test('localhost:porta e versões não viram hora', () => {
    expect(show('localhost:3000 v1.2.3 12:34')).toEqual([])
  })
})

describe('diffLine', () => {
  const run = (lines: string[]) => {
    let inDiff = false
    return lines.map((l) => {
      const r = diffLine(l, inDiff)
      inDiff = r.inDiff
      return r.kind
    })
  }

  test('marca + e - só dentro de um diff', () => {
    expect(
      run([
        '- item de lista',
        'diff --git a/x.ts b/x.ts',
        '--- a/x.ts',
        '+++ b/x.ts',
        '@@ -1,2 +1,2 @@',
        ' contexto',
        '-velho',
        '+novo',
        'PS C:> ',
        '- outra lista',
      ]),
    ).toEqual([null, null, null, null, 'hunk', null, 'removed', 'added', null, null])
  })
})

test('gatilhos: só regras com avisar/marcar, mesmo com o trecho pintado por outra', () => {
  const rules = compileRules([
    { pattern: 'ready', color: '#00ff00' },
    { pattern: 'ready on', color: '#ff0000', notify: true },
    { pattern: 'FAIL', color: '#ff0000', mark: true },
  ])
  expect(findTriggers('  ready on localhost:5173 ', rules)).toEqual([
    { pattern: 'ready on', notify: true, mark: false, line: 'ready on localhost:5173' },
  ])
  expect(findTriggers('2 FAIL, 3 ok', rules).map((t) => t.pattern)).toEqual(['FAIL'])
  expect(findTriggers('nada aqui', rules)).toEqual([])
  // A regex é global: testar duas vezes seguidas dá o mesmo resultado.
  expect(findTriggers('FAIL', rules)).toHaveLength(1)
  expect(findTriggers('FAIL', rules)).toHaveLength(1)
})

test('gatilhos: um disparo por regra a cada 5 s', () => {
  let t = 0
  const gate = triggerGate(() => t)
  expect(gate('a')).toBe(true)
  expect(gate('a')).toBe(false)
  expect(gate('b')).toBe(true)
  t = TRIGGER_INTERVAL_MS
  expect(gate('a')).toBe(true)
})

describe('stackFrame', () => {
  const kinds = (lines: string[]) => {
    let prev: FrameState | null = null
    return lines.map((l) => {
      prev = stackFrame(l, prev)
      return prev?.kind ?? null
    })
  }

  test('JS: node_modules e internos do Node são de biblioteca, o resto é do projeto', () => {
    expect(
      kinds([
        'TypeError: x is undefined',
        String.raw`    at parse (D:\app\src\parse.ts:12:5)`,
        String.raw`    at Object.run (D:\app\node_modules\vite\dist\index.js:3:1)`,
        '    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)',
        '    at new Promise (<anonymous>)',
      ]),
    ).toEqual([null, 'own', 'library', 'library', 'library'])
  })

  test('Python: o código do frame segue o tipo da linha File', () => {
    expect(
      kinds([
        'Traceback (most recent call last):',
        '  File "/home/a/app/main.py", line 3, in <module>',
        '    run()',
        '  File "/usr/lib/python3.12/site-packages/requests/api.py", line 59, in get',
        '    return request("get", url)',
        '           ^^^^^^^^^^^^^^^^^^^',
        'ValueError: ruim',
      ]),
    ).toEqual([null, 'own', 'own', 'library', 'library', 'library', null])
  })

  test('Rust: std e /rustc/ são de biblioteca', () => {
    expect(
      kinds([
        '   0: std::panicking::begin_panic',
        '             at /rustc/abc123/library/std/src/panicking.rs:616:12',
        '   1: termo::main',
        '             at ./src/main.rs:4:5',
      ]),
    ).toEqual(['library', 'library', 'own', 'own'])
  })

  test('Java e .NET', () => {
    expect(
      kinds([
        '\tat com.acme.App.main(App.java:10)',
        '\tat java.base/java.lang.Thread.run(Thread.java:833)',
        '\t... 12 more',
        '   at System.Linq.Enumerable.First[TSource](IEnumerable`1 source)',
      ]),
    ).toEqual(['own', 'library', 'library', 'library'])
  })

  test('texto comum não é stack trace', () => {
    expect(kinds(['compilando 3 arquivos', '- item da lista', 'at home'])).toEqual([null, null, null])
  })
})

describe('folderLength', () => {
  test('até a última barra, nos dois sentidos', () => {
    expect(folderLength('src/lib/shell.ts')).toBe(8)
    expect(folderLength(String.raw`C:\proj\main.rs`)).toBe(8)
    expect(folderLength('main.rs')).toBe(0)
  })
})

describe('errorBlock', () => {
  test('leva o stack trace recuado e para na linha sem recuo', () => {
    const lines = ['TypeError: x is undefined', '    at foo (src/a.ts:3:5)', '    at bar (src/b.ts:9:1)  ', 'next line']
    expect(errorBlock(lines)).toBe('TypeError: x is undefined\n    at foo (src/a.ts:3:5)\n    at bar (src/b.ts:9:1)')
  })

  test('para na linha vazia; erro sozinho fica só ele', () => {
    expect(errorBlock(['error[E0308]: mismatched types', ' --> src/main.rs:2:5', '', '   | x'])).toBe(
      'error[E0308]: mismatched types\n --> src/main.rs:2:5',
    )
    expect(errorBlock(['warn: deprecated  '])).toBe('warn: deprecated')
  })
})

describe('errorSearchUrl', () => {
  const q = (line: string) => new URL(errorSearchUrl(line)).searchParams.get('q')

  test('tira caminhos, URLs e a hora da mensagem', () => {
    expect(q("src/app.ts(10,5): error TS2322: Type 'string' is not assignable to type 'number'.")).toBe(
      "error TS2322: Type 'string' is not assignable to type 'number'.",
    )
    expect(q('[12:00:01] Error: ENOENT: no such file, open C:\\Users\\ana\\x.json')).toBe(
      'Error: ENOENT: no such file, open',
    )
    expect(q('Failed to fetch http://localhost:3000/api')).toBe('Failed to fetch')
  })
})

describe('errorInfo', () => {
  test('mensagem, código com dica e arquivos do stack trace', () => {
    const info = errorInfo(
      [
        '[12:00:01] Error: listen EADDRINUSE: address already in use :::3000',
        '    at Server.setupListenHandle (node:net:1817:16)',
        '    at start (src/server.ts:12:3)',
        '    at main (node_modules/x/index.js:4:1)',
      ].join('\n'),
    )
    expect(info.message).toBe('Error: listen EADDRINUSE: address already in use :::3000')
    expect(info.code).toBe('EADDRINUSE')
    expect(info.hint).toContain('porta')
    expect(info.frames.map((f) => [f.file.text, f.library])).toEqual([
      ['src/server.ts:12:3', false],
      ['node_modules/x/index.js:4:1', true],
    ])
  })

  test('código do compilador sem dica', () => {
    const info = errorInfo("src/app.ts(10,5): error TS2322: Type 'string' is not assignable to type 'number'.")
    expect(info.code).toBe('TS2322')
    expect(info.hint).toBeNull()
    expect(info.frames).toHaveLength(1)
  })
})

test('errorInfo: [ERROR] não é código', () => {
  expect(errorInfo('[ERROR] falhou ao conectar').code).toBeNull()
})
