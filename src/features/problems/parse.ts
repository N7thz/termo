/**
 * Problemas na saída de um comando, como os "problem matchers" do VS Code: erros e avisos de compiladores,
 * linters e pilhas de exceção, com o arquivo e a posição quando a ferramenta diz. Funções puras: recebem as
 * linhas lógicas da saída (já sem as quebras do terminal) e devolvem o que acharam, com o índice da linha.
 *
 * Formatos: tsc (`a.ts(3,5): error TS2322: ...` e o modo pretty `a.ts:3:5 - error TS2322: ...`), o
 * `arquivo:linha:coluna: error: ...` do gcc/clang/go/eslint -f unix, rustc/cargo (`error[E0308]: ...` com o
 * `--> arquivo:linha:coluna` logo abaixo), ESLint stylish (o caminho numa linha e `  3:5  error  ...` embaixo),
 * Biome (`arquivo:3:5 lint/... ━━━` e o `× mensagem`), Python (Traceback) e Node (`Error: ...` com `at`).
 */

export type ProblemSeverity = 'error' | 'warning'

export interface ParsedProblem {
  severity: ProblemSeverity
  message: string
  /** Caminho como a ferramenta escreveu (relativo à pasta do comando ou absoluto). */
  file?: string
  line?: number
  column?: number
  /** Código da regra ou do erro (TS2322, E0308, no-unused-vars). */
  code?: string
  /** Índice, nas linhas recebidas, da linha que mostra o problema (para ir até ela no terminal). */
  row: number
}

/** Limite por comando: uma saída com milhares de avisos não enche o painel. */
export const MAX_PROBLEMS = 500

// biome-ignore lint/suspicious/noControlCharactersInRegex: tira as cores ANSI que sobraram no texto.
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g
const clean = (s: string) => s.replace(ANSI, '').trimEnd()

const sev = (word: string): ProblemSeverity | null => {
  const w = word.toLowerCase()
  if (w === 'error' || w === 'fatal error' || w === 'fatal') return 'error'
  if (w === 'warning' || w === 'warn') return 'warning'
  return null
}

const num = (s: string | undefined) => {
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

// Caminho de arquivo com extensão (sem espaços, ou com espaços dentro de um caminho do Windows).
const PATH = String.raw`((?:[A-Za-z]:)?[^\s:()"'<>|]*[^\s:()"'<>|.]\.[A-Za-z0-9]{1,10})`

// tsc clássico: src/a.ts(3,5): error TS2322: mensagem
const TSC = new RegExp(String.raw`^\s*${PATH}\((\d+),(\d+)\):\s*(error|warning)\s+(TS\d+):\s*(.+)$`, 'i')
// tsc pretty: src/a.ts:3:5 - error TS2322: mensagem
const TSC_PRETTY = new RegExp(String.raw`^\s*${PATH}:(\d+):(\d+)\s+-\s+(error|warning)\s+(TS\d+):\s*(.+)$`, 'i')
// gcc/clang/go vet/eslint unix: a.c:3:5: error: mensagem  (a coluna é opcional)
const GCC = new RegExp(
  String.raw`^\s*${PATH}:(\d+)(?::(\d+))?:\s*(fatal error|error|warning|warn)\s*:?\s+(.+?)(?:\s+\[([\w/@.-]+)\])?$`,
  'i',
)
// go build: ./main.go:5:2: undefined: x  (sem a palavra error; só conta num comando que falhou)
const GO = new RegExp(String.raw`^\s*${PATH}:(\d+):(\d+):\s+(.+)$`)
// rustc/cargo: error[E0308]: mensagem / warning: mensagem
const RUST_HEAD = /^(error|warning)(?:\[(E\d+)\])?:\s+(.+)$/
const RUST_ARROW = new RegExp(String.raw`^\s*-->\s+${PATH}:(\d+):(\d+)`)
// Linhas de resumo do cargo que não são problemas.
const RUST_SUMMARY =
  /^(could not compile|aborting due to|build failed|unused manifest key|`[^`]+` \((lib|bin|lib test|bin test)\) generated|\d+ warnings? emitted|some errors have detailed explanations|for more information about)/i
// ESLint stylish:   3:5  error  mensagem  regra
const ESLINT_ROW = /^\s+(\d+):(\d+)\s+(error|warning)\s+(.+?)(?:\s{2,}([@\w/-]+))?\s*$/
const PATH_ALONE = new RegExp(`^${PATH}$`)
// Biome: src/a.ts:3:5 lint/style/useConst  FIXABLE  ━━━━
const BIOME_HEAD = new RegExp(String.raw`^\s*${PATH}:(\d+):(\d+)\s+([\w/]+)(?:\s+[A-Z]+)*\s+━+\s*$`)
const BIOME_MSG = /^\s+([×!])\s+(.+)$/
// Python
const PY_FRAME = /^\s*File "(.+?)", line (\d+)/
const PY_EXC = /^([A-Z]\w*(?:\.\w+)*(?:Error|Exception|Warning|Exit|Interrupt)):?\s*(.*)$/
// Node: Error: mensagem / TypeError: ... e depois    at f (C:\x\a.js:3:5)
const NODE_ERR = /^(?:Uncaught\s+)?([A-Z]\w*Error|Error)(?:\s*\[[\w_]+\])?:\s+(.+)$/
const NODE_AT = new RegExp(String.raw`^\s+at\s+(?:.*?\()?(?:file:\/\/\/?)?${PATH}:(\d+):(\d+)\)?\s*$`)

const isDependency = (file: string) => /node_modules|^node:|internal[\\/]/.test(file)

/**
 * Problemas nas linhas da saída. `failed` diz se o comando saiu com erro: só então linhas genéricas como as do
 * `go build` (`a.go:5:2: undefined: x`) contam.
 */
export function parseProblems(rawLines: readonly string[], failed = false): ParsedProblem[] {
  const lines = rawLines.map(clean)
  const out: ParsedProblem[] = []
  const push = (p: ParsedProblem) => {
    if (out.length < MAX_PROBLEMS) out.push(p)
  }
  let eslintFile: string | null = null

  for (let i = 0; i < lines.length && out.length < MAX_PROBLEMS; i++) {
    const line = lines[i]
    if (!line.trim()) {
      eslintFile = null
      continue
    }

    let m = TSC.exec(line) ?? TSC_PRETTY.exec(line)
    if (m) {
      const [, file, l, c, word, code, message] = m
      push({ severity: sev(word) ?? 'error', message, file, line: num(l), column: num(c), code, row: i })
      continue
    }

    m = BIOME_HEAD.exec(line)
    if (m) {
      const [, file, l, c, code] = m
      // A mensagem vem algumas linhas abaixo, depois de uma linha em branco.
      for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
        const msg = BIOME_MSG.exec(lines[j])
        if (!msg) continue
        push({
          severity: msg[1] === '×' ? 'error' : 'warning',
          message: msg[2],
          file,
          line: num(l),
          column: num(c),
          code,
          row: i,
        })
        break
      }
      continue
    }

    m = GCC.exec(line)
    if (m) {
      const [, file, l, c, word, message, code] = m
      push({ severity: sev(word) ?? 'error', message, file, line: num(l), column: num(c), code, row: i })
      continue
    }

    m = RUST_HEAD.exec(line)
    if (m) {
      const [, word, code, message] = m
      if (RUST_SUMMARY.test(message)) continue
      const p: ParsedProblem = { severity: sev(word) ?? 'error', message, code, row: i }
      for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
        const arrow = RUST_ARROW.exec(lines[j])
        if (arrow) {
          p.file = arrow[1]
          p.line = num(arrow[2])
          p.column = num(arrow[3])
          break
        }
      }
      push(p)
      continue
    }

    m = ESLINT_ROW.exec(line)
    if (m && eslintFile) {
      const [, l, c, word, message, code] = m
      push({ severity: sev(word) ?? 'error', message, file: eslintFile, line: num(l), column: num(c), code, row: i })
      continue
    }
    m = PATH_ALONE.exec(line.trim())
    if (m && /^\s*\d+:\d+\s+(error|warning)\s/.test(lines[i + 1] ?? '')) {
      eslintFile = m[1]
      continue
    }

    if (/^Traceback \(most recent call last\):/.test(line)) {
      let frame: { file: string; line?: number; row: number } | null = null
      let j = i + 1
      for (; j < lines.length; j++) {
        const f = PY_FRAME.exec(lines[j])
        if (f) {
          frame = { file: f[1], line: num(f[2]), row: j }
          continue
        }
        if (/^\S/.test(lines[j])) break
      }
      const exc = PY_EXC.exec(lines[j] ?? '')
      if (exc) {
        push({
          severity: 'error',
          message: exc[2] ? `${exc[1]}: ${exc[2]}` : exc[1],
          file: frame?.file,
          line: frame?.line,
          row: j,
        })
        i = j
      }
      continue
    }

    m = NODE_ERR.exec(line)
    if (m && NODE_AT.test(lines[i + 1] ?? '')) {
      const p: ParsedProblem = { severity: 'error', message: `${m[1]}: ${m[2]}`, row: i }
      // O primeiro quadro que é do projeto (não de node_modules nem do próprio Node).
      for (let j = i + 1; j < lines.length; j++) {
        const at = NODE_AT.exec(lines[j])
        if (!at) break
        if (isDependency(at[1])) continue
        p.file = at[1]
        p.line = num(at[2])
        p.column = num(at[3])
        break
      }
      push(p)
      continue
    }

    if (failed) {
      m = GO.exec(line)
      if (m && !/^\s*at\s/.test(line)) {
        const [, file, l, c, message] = m
        push({ severity: 'error', message, file, line: num(l), column: num(c), row: i })
      }
    }
  }
  return out
}

/** "3 erros · 1 aviso", "Sem problemas". */
export function problemsSummary(errors: number, warnings: number): string {
  const parts: string[] = []
  if (errors) parts.push(`${errors} ${errors === 1 ? 'erro' : 'erros'}`)
  if (warnings) parts.push(`${warnings} ${warnings === 1 ? 'aviso' : 'avisos'}`)
  return parts.length ? parts.join(' · ') : 'Sem problemas'
}
