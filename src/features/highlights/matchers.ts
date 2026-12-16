/**
 * Reconhecimento de trechos na saída do terminal. Funções puras: recebem o texto de uma linha
 * e devolvem posições (colunas, fim exclusivo) — o TerminalView transforma isso em links e marcas.
 */

export type LinkKind = 'file' | 'hash' | 'address' | 'ip'

export interface TextMatch {
  kind: LinkKind
  start: number
  end: number
  text: string
  /** Para `file`: caminho sem a posição, e linha/coluna se vieram junto. */
  path?: string
  line?: number
  column?: number
}

export type Severity = 'error' | 'warning'

// Extensões comuns de código/config; exigir extensão evita casar palavras soltas como "a/b".
const EXT =
  'tsx?|jsx?|mjs|cjs|json|jsonc|rs|toml|py|go|java|kt|cs|cpp|cc|c|h|hpp|rb|php|swift|css|scss|html|vue|svelte|md|mdx|ya?ml|sql|sh|ps1|psm1|lock|env|txt|log|prisma|graphql|astro|xml|ini|cfg|conf|dockerfile|gradle|lua|zig|dart|ex|exs|erl|hs|ml|scala|clj|r|pl' +
  // Documentos, planilhas, mídia e compactados (os tipos do card do arquivo).
  '|pdf|docx?|odt|rtf|xlsx?|xlsm|ods|csv|tsv|pptx?|odp|png|jpe?g|gif|webp|bmp|ico|svg|tiff?|avif|mp4|webm|mkv|mov|avi|mp3|wav|ogg|flac|aac|opus|m4a|zip|rar|7z|gz|tgz|tar|bz2|xz|json5|markdown'

/**
 * Caminhos com extensão, opcionalmente com posição:
 * `src/App.tsx:42:10`, `C:\proj\main.rs:7`, `./a/b.ts(12,5)`, `../x.json`, `D:/x/y.md`, `@docs/a.pdf` (menção do
 * Claude Code: o `@` fica fora do caminho).
 * Com unidade (`C:\`), os nomes aceitam espaço e acento (`C:\Users\PC\Área de Trabalho\03 - Placas\x.pdf`): o
 * começo é inequívoco e cada nome para nos caracteres que o Windows proíbe. Nenhum nome começa com espaço, para
 * "C:\temp\ e depois x.pdf" não virar um caminho só. Sem unidade, espaço continua cortando (não há como saber onde
 * o caminho começa no meio de uma frase).
 */
const WIN_NAME = String.raw`(?! )[^\\/:*?"<>|\r\n]`
const FILE_RE = new RegExp(
  String.raw`(?<![\w/\\.@-])@?((?:[A-Za-z]:[\\/](?:${WIN_NAME}+[\\/])*(?:${WIN_NAME}[^\\/:*?"<>|\r\n]*?)?|(?:\.{1,2}[\\/]|[\\/])?(?:[\w@.+-]+[\\/])*[\w@.+-]*)\.(?:${EXT}))(?:(?::(\d+))(?::(\d+))?|\((\d+),(\d+)\))?(?![\w])`,
  'gi',
)

// Hash do git: 7 a 40 hex, com pelo menos uma letra e um dígito (não casa números nem palavras).
const HASH_RE = /(?<![\w-])(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{7,40}(?![\w-])/g

// Endereço com porta: localhost:1420, 127.0.0.1:4747, 0.0.0.0:3000, [::1]:8080.
const ADDRESS_RE = /(?<![\w./:-])((?:localhost|\d{1,3}(?:\.\d{1,3}){3}|\[::1\]):\d{2,5})(?![\w:])/g

// IPv4 solto (sem porta).
const IP_RE = /(?<![\w.:-])((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})(?![\w.:])/g

function overlaps(a: TextMatch, list: TextMatch[]) {
  return list.some((b) => a.start < b.end && b.start < a.end)
}

/** Links da linha: arquivos, endereços com porta, IPs e hashes (nesta prioridade, sem sobreposição). */
export function findLinks(line: string): TextMatch[] {
  const found: TextMatch[] = []

  for (const m of line.matchAll(FILE_RE)) {
    const [whole, path, l1, c1, l2, c2] = m
    // shortcut: um "@scope/x.ts" solto também perde o "@"; raro fora de node_modules (lá vem depois de "/").
    const at = whole.startsWith('@') ? 1 : 0
    const text = whole.slice(at)
    // URLs são tratadas pelo addon de links da web.
    if (/^[a-z]+:\/\//i.test(line.slice(Math.max(0, m.index - 10), m.index + text.length)) && !/^[A-Za-z]:/.test(path))
      continue
    const lineNo = Number(l1 ?? l2) || undefined
    const col = Number(c1 ?? c2) || undefined
    const start = m.index + at
    found.push({ kind: 'file', start, end: start + text.length, text, path, line: lineNo, column: col })
  }

  const add = (re: RegExp, kind: LinkKind) => {
    for (const m of line.matchAll(re)) {
      const match: TextMatch = { kind, start: m.index, end: m.index + m[0].length, text: m[0] }
      if (!overlaps(match, found) && !insideUrl(line, match)) found.push(match)
    }
  }
  add(ADDRESS_RE, 'address')
  add(IP_RE, 'ip')
  add(HASH_RE, 'hash')

  return found.sort((a, b) => a.start - b.start)
}

/**
 * Caminho escolhido à mão (a pessoa selecionou um trecho que a detecção automática não pegou, como
 * "meu arquivo lorem.pdf"): tira espaços, aspas, crases, parênteses e o `@` de menção em volta, a pontuação do fim
 * da frase e a posição (`:12:3` ou `(12,3)`). Não exige extensão: quem confere se o arquivo existe é o card.
 * `null` para seleção vazia, de mais de uma linha ou URL.
 */
export function pathFromSelection(text: string): { path: string; line?: number; column?: number } | null {
  let s = text.trim()
  if (!s || /[\r\n]/.test(s) || /^[a-z][\w+.-]*:\/\//i.test(s)) return null
  for (let prev = ''; prev !== s; ) {
    prev = s
    s = s
      .replace(/^(["'`(<[{])(.*)(["'`)>\]}])$/s, (all, a: string, mid: string, b: string) =>
        '"\'`'.includes(a) ? (a === b ? mid : all) : '(<[{'.indexOf(a) === ')>]}'.indexOf(b) ? mid : all,
      )
      .replace(/[.,;!?]+$/, '')
      .replace(/^@/, '')
      .trim()
  }
  const pos = /(?::(\d+)(?::(\d+))?|\((\d+),(\d+)\))$/.exec(s)
  // "C:" sozinho não é posição: o `:` da unidade vem logo depois da letra.
  if (pos && pos.index > 1) {
    const path = s.slice(0, pos.index)
    return path ? { path, line: Number(pos[1] ?? pos[3]), column: Number(pos[2] ?? pos[4]) || undefined } : null
  }
  return s ? { path: s } : null
}

/** Trecho que faz parte de uma URL (http://...) — o addon de links já cuida dela. */
function insideUrl(line: string, m: TextMatch) {
  for (const u of line.matchAll(/https?:\/\/\S+/g)) {
    if (m.start >= u.index && m.end <= u.index + u[0].length) return true
  }
  return false
}

const ERROR_RE =
  /(?<![\w-])(error|errors|erro|erros|failed|failure|fail|panicked|panic|exception|fatal|traceback)(?![\w-])|[✖✗✘×]|\bERR!/i
const WARNING_RE = /(?<![\w-])(warn|warning|warnings|aviso|avisos|deprecated|obsoleto)(?![\w-])|⚠/i
/** "0 errors", "no errors", "sem erros", "error: 0" — resumo sem problema. */
const ZERO_RE =
  /(?<![\w.])(0|no|zero|sem|nenhum)\s+(errors?|erros?|warnings?|avisos?|failures?|failed|fail)\b|\b(errors?|warnings?|failed|fail)\s*[:=]\s*0\b/i

/**
 * Classifica a linha. Linhas que só falam de "0 erros" não contam; quando uma linha tem
 * erro e aviso, vale o erro.
 */
export function classifyLine(line: string): Severity | null {
  const text = line.trim()
  if (!text) return null
  const cleaned = text.replace(new RegExp(ZERO_RE.source, 'gi'), '')
  if (ERROR_RE.test(cleaned)) return 'error'
  if (WARNING_RE.test(cleaned)) return 'warning'
  return null
}

export interface CustomRule {
  pattern: string
  color: string
  notify?: boolean
  mark?: boolean
}

export interface CompiledRule {
  re: RegExp
  color: string
  /** O padrão como foi escrito (aparece no aviso do gatilho). */
  pattern: string
  notify: boolean
  mark: boolean
}

/** Regra que disparou numa linha (gatilho): o que fazer e a linha inteira. */
export interface TriggerHit {
  pattern: string
  notify: boolean
  mark: boolean
  line: string
}

/** Compila as regras do usuário; padrões inválidos são ignorados (não quebram o terminal). */
export function compileRules(rules: readonly CustomRule[]): CompiledRule[] {
  const out: CompiledRule[] = []
  for (const r of rules) {
    if (!r.pattern || r.pattern.length > 200 || !/^#[0-9a-f]{6}$/i.test(r.color)) continue
    try {
      out.push({
        re: new RegExp(r.pattern, 'gi'),
        color: r.color,
        pattern: r.pattern,
        notify: r.notify === true,
        mark: r.mark === true,
      })
    } catch {
      // regex inválida: ignora
    }
  }
  return out
}

/** Gatilhos da linha: cada regra com avisar ou marcar que casa com ela (mesmo se outra regra pintou o trecho). */
export function findTriggers(line: string, rules: readonly CompiledRule[]): TriggerHit[] {
  const out: TriggerHit[] = []
  for (const r of rules) {
    if (!r.notify && !r.mark) continue
    r.re.lastIndex = 0
    const hit = r.re.test(line)
    r.re.lastIndex = 0
    if (hit) out.push({ pattern: r.pattern, notify: r.notify, mark: r.mark, line: line.trim() })
  }
  return out
}

/** Um disparo por regra a cada `TRIGGER_INTERVAL_MS` por aba: saída em laço não inunda a central. */
export const TRIGGER_INTERVAL_MS = 5000

export function triggerGate(now: () => number = Date.now) {
  const last = new Map<string, number>()
  return (pattern: string) => {
    const t = now()
    const prev = last.get(pattern)
    if (prev != null && t - prev < TRIGGER_INTERVAL_MS) return false
    last.set(pattern, t)
    return true
  }
}

/** Trechos da linha que casam com as regras próprias (sem sobreposição, a primeira regra vence). */
export function findCustom(line: string, rules: readonly CompiledRule[]) {
  const out: { start: number; end: number; color: string }[] = []
  for (const { re, color } of rules) {
    re.lastIndex = 0
    for (const m of line.matchAll(re)) {
      if (!m[0]) continue
      const hit = { start: m.index, end: m.index + m[0].length, color }
      if (!out.some((o) => hit.start < o.end && o.start < hit.end)) out.push(hit)
      if (out.length > 50) return out
    }
  }
  return out
}

export function isValidRulePattern(pattern: string) {
  if (!pattern || pattern.length > 200) return false
  try {
    new RegExp(pattern)
    return true
  } catch {
    return false
  }
}

export type TokenKind = 'level-error' | 'level-warning' | 'level-info' | 'level-debug' | 'timestamp' | 'uuid'

export interface TokenMatch {
  kind: TokenKind
  start: number
  end: number
}

export interface TokenToggles {
  logLevels: boolean
  timestamps: boolean
  uuids: boolean
}

// Nível de log em maiúsculas (INFO, WARN...) ou entre colchetes em qualquer caixa ([info], [Error]).
// Exigir maiúsculas fora dos colchetes evita colorir "info" e "error" no meio de frases.
const LEVEL_RE =
  /(?<![\w-])(?:\[(fatal|crit(?:ical)?|error|err|warn(?:ing)?|info|notice|debug|trace)\]|(FATAL|CRIT(?:ICAL)?|ERROR|ERR|WARN(?:ING)?|INFO|NOTICE|DEBUG|TRACE))(?![\w-])/gi

const LEVEL_KIND: Record<string, TokenKind> = {
  fatal: 'level-error',
  crit: 'level-error',
  critical: 'level-error',
  error: 'level-error',
  err: 'level-error',
  warn: 'level-warning',
  warning: 'level-warning',
  info: 'level-info',
  notice: 'level-info',
  debug: 'level-debug',
  trace: 'level-debug',
}

// ISO 8601 (2026-11-22T14:05:09.123Z, 2026-11-22 14:05), data dd/mm/aaaa e hora solta (14:05:09).
const TIMESTAMP_RE =
  /(?<![\w:.-])(?:\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?|\d{2}\/\d{2}\/\d{4}(?: \d{2}:\d{2}(?::\d{2})?)?|\d{2}:\d{2}:\d{2}(?:[.,]\d+)?)(?![\w:])/g

const UUID_RE = /(?<![\w-])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\w-])/gi

/** Níveis de log, datas/horas e UUIDs da linha, sem sobreposição (nesta prioridade). */
export function findTokens(line: string, on: TokenToggles): TokenMatch[] {
  const out: TokenMatch[] = []
  const push = (m: TokenMatch) => {
    if (!out.some((o) => m.start < o.end && o.start < m.end)) out.push(m)
  }
  if (on.logLevels) {
    for (const m of line.matchAll(LEVEL_RE)) {
      // Fora dos colchetes, só vale em maiúsculas (a flag `i` é para o caso entre colchetes).
      if (m[2] && m[2] !== m[2].toUpperCase()) continue
      const word = (m[1] ?? m[2]).toLowerCase()
      push({ kind: LEVEL_KIND[word], start: m.index, end: m.index + m[0].length })
    }
  }
  if (on.timestamps) {
    for (const m of line.matchAll(TIMESTAMP_RE)) push({ kind: 'timestamp', start: m.index, end: m.index + m[0].length })
  }
  if (on.uuids) {
    for (const m of line.matchAll(UUID_RE)) push({ kind: 'uuid', start: m.index, end: m.index + m[0].length })
  }
  return out.sort((a, b) => a.start - b.start).slice(0, 50)
}

export type DiffKind = 'added' | 'removed' | 'hunk'

/**
 * Linha de diff unificado (git diff, patch). `inDiff` diz se a saída está dentro de um diff:
 * fora dele, "- item" de uma lista não vira linha removida. Devolve o tipo e se o diff continua.
 */
export function diffLine(line: string, inDiff: boolean): { kind: DiffKind | null; inDiff: boolean } {
  if (/^(diff --git |index [0-9a-f]+\.\.|--- (a\/|\/dev\/null)|\+\+\+ (b\/|\/dev\/null))/.test(line)) {
    return { kind: null, inDiff: true }
  }
  if (/^@@ -\d+(,\d+)? \+\d+(,\d+)? @@/.test(line)) return { kind: 'hunk', inDiff: true }
  if (!inDiff) return { kind: null, inDiff: false }
  if (line.startsWith('+')) return { kind: 'added', inDiff: true }
  if (line.startsWith('-')) return { kind: 'removed', inDiff: true }
  // Contexto do diff começa com espaço; qualquer outra coisa encerra o diff.
  if (line.startsWith(' ') || line.startsWith(' No newline')) return { kind: null, inDiff: true }
  return { kind: null, inDiff: false }
}

export type FrameKind = 'library' | 'own'

/** Linha de stack trace reconhecida; `python` diz que as linhas indentadas seguintes são o código do frame. */
export interface FrameState {
  kind: FrameKind
  python: boolean
}

// Frame com "at": JS/TS (Node, Bun, Deno), Java/Kotlin, .NET e a linha de posição do backtrace do Rust.
const AT_FRAME_RE = /^\s+at\s+\S/
// Frame numerado do backtrace do Rust: "  12: std::rt::lang_start".
const RUST_FRAME_RE = /^\s+\d+:\s+\S/
const PY_FRAME_RE = /^\s+File "([^"]+)", line \d+/
// Código de terceiros ou do runtime: dependências, módulos internos do Node, bibliotecas padrão.
const LIBRARY_AT_RE =
  /node_modules|node:internal|\(node:|\(internal\/|<anonymous>|\(native\)|\/rustc\/|[\\/]\.cargo[\\/]registry|[\\/]\.rustup[\\/]|^\s+at\s+(?:java|javax|jdk|sun|com\.sun|kotlin|kotlinx|scala|org\.junit|org\.springframework|org\.apache|System|Microsoft)\.|^\s+at\s+async\s+Promise\.all/
const LIBRARY_RUST_RE =
  /^\s+\d+:\s+(?:<?(?:std|core|alloc|tokio|futures\w*|rayon\w*|tracing\w*)::|__rust|rust_begin_unwind|rust_panic|_?start\b|__libc|BaseThreadInitThunk|RtlUserThreadStart|<unknown>)/
const LIBRARY_PY_RE = /site-packages|dist-packages|[\\/]lib[\\/]python\d|[\\/]Lib[\\/]|^<frozen |^<string>$/

/**
 * Linha de stack trace (JS/TS, Python, Rust, Java/Kotlin, .NET): do projeto (`own`) ou de biblioteca e
 * runtime (`library`). `prev` é o resultado da linha anterior: no Python o código e o `^^^^` do frame vêm
 * nas linhas indentadas logo depois do `File "..."` e seguem o tipo dele. `null` fora de stack trace.
 */
export function stackFrame(line: string, prev: FrameState | null): FrameState | null {
  const py = PY_FRAME_RE.exec(line)
  if (py) return { kind: LIBRARY_PY_RE.test(py[1]) ? 'library' : 'own', python: true }
  if (prev?.python && /^\s{4,}\S/.test(line)) return prev
  if (AT_FRAME_RE.test(line)) return { kind: LIBRARY_AT_RE.test(line) ? 'library' : 'own', python: false }
  if (/^\s+\.\.\. \d+ more\s*$/.test(line)) return { kind: 'library', python: false }
  if (RUST_FRAME_RE.test(line)) return { kind: LIBRARY_RUST_RE.test(line) ? 'library' : 'own', python: false }
  return null
}

/** A parte da pasta de um caminho (até a última barra, inclusive); 0 se o caminho não tem pasta. */
export function folderLength(path: string): number {
  return Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1
}

/** Linhas de detalhe que seguem um erro: recuadas (stack trace, `-->` do Rust, `|` com o código) até 40. */
const MAX_ERROR_LINES = 40

/**
 * O texto de um erro para copiar: a linha dele (`lines[0]`, já com as continuações quebradas) e as linhas recuadas
 * logo abaixo (stack trace, contexto do compilador), até a primeira linha vazia ou sem recuo.
 */
export function errorBlock(lines: readonly string[]): string {
  const out = [lines[0].trimEnd()]
  for (const line of lines.slice(1, MAX_ERROR_LINES + 1)) {
    if (!/^\s+\S/.test(line)) break
    out.push(line.trimEnd())
  }
  return out.join('\n')
}

/**
 * Busca na web por um erro: a mensagem sem o que é desta máquina (caminhos de arquivo, URLs, hora), que não ajuda
 * a achar nada e não deve sair do PC.
 */
export function errorSearchUrl(line: string): string {
  let text = line
  for (const m of findLinks(line).reverse()) text = text.slice(0, m.start) + text.slice(m.end)
  const query = text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[A-Za-z]:\\\S*|\/(?:home|Users)\/\S*/g, '')
    .replace(/^\s*\[?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\]?\s*/, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:;,.-]+|[\s:;,-]+$/g, '')
    .slice(0, 200)
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`
}

export interface ErrorFrame {
  file: TextMatch
  /** Dependência ou runtime (node_modules, node:internal...), em tom discreto no painel. */
  library: boolean
}

export interface ErrorInfo {
  /** A primeira linha, sem a hora no começo. */
  message: string
  /** Código do erro, se houver: TS2322, E0308, ENOENT, CS0103, HTTP 404... */
  code: string | null
  /** O que o código costuma querer dizer, para os mais comuns. */
  hint: string | null
  /** Arquivos citados no erro e no stack trace, sem repetir. */
  frames: ErrorFrame[]
}

const CODE_RE =
  /\b(TS\d{4}|E\d{4}|CS\d{4}|E(?!RROR\b)[A-Z]{3,}[A-Z_]*|ERR_[A-Z_]+|MODULE_NOT_FOUND)\b|\b(?:status(?: code)?|HTTP)\s*(\d{3})\b/

/** Dica curta dos códigos de sistema e do Node que mais aparecem (o resto fica para a explicação do Claude). */
const CODE_HINTS: Record<string, string> = {
  ENOENT: 'Arquivo ou pasta não existe no caminho indicado. Confira o caminho e a pasta atual.',
  EADDRINUSE: 'A porta já está em uso por outro processo. Feche o outro servidor ou use outra porta.',
  EACCES: 'Sem permissão para o arquivo ou a porta. Portas abaixo de 1024 e pastas protegidas pedem permissão.',
  EPERM: 'Operação não permitida: arquivo travado por outro programa, somente leitura ou sem permissão.',
  ECONNREFUSED: 'Nada respondeu no endereço: o servidor está parado ou em outra porta.',
  ETIMEDOUT: 'A conexão demorou demais: rede, firewall ou o servidor não respondeu.',
  ENOTFOUND: 'O nome do host não foi encontrado (DNS). Confira o endereço e a conexão.',
  EEXIST: 'Já existe um arquivo ou pasta com esse nome.',
  EBUSY: 'O arquivo está em uso por outro programa.',
  MODULE_NOT_FOUND: 'Módulo não encontrado: falta instalar a dependência ou o caminho do import está errado.',
  ERR_MODULE_NOT_FOUND: 'Módulo não encontrado: falta instalar a dependência ou o caminho do import está errado.',
}

/** O que mostrar no painel de um erro (`text`: a saída de `errorBlock`). */
export function errorInfo(text: string): ErrorInfo {
  const lines = text.split('\n')
  const message = lines[0].replace(/^\s*\[?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\]?\s*/, '').trim()
  const m = CODE_RE.exec(text)
  const code = m ? (m[1] ?? `HTTP ${m[2]}`) : null
  const seen = new Set<string>()
  const frames: ErrorFrame[] = []
  let frame: FrameState | null = null
  for (const line of lines) {
    frame = stackFrame(line, frame)
    for (const file of findLinks(line)) {
      if (file.kind !== 'file' || seen.has(file.text)) continue
      seen.add(file.text)
      frames.push({ file, library: frame?.kind === 'library' || /node_modules|^node:/.test(file.text) })
    }
  }
  return { message, code, hint: (code && CODE_HINTS[code]) ?? null, frames }
}
