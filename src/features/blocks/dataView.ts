/**
 * Saída de um bloco vista como dados: JSON (árvore), JSON por linha (NDJSON), CSV/TSV e as tabelas do
 * PowerShell (Format-Table, com a linha de traços embaixo do cabeçalho) viram tabela. Uma resposta HTTP com
 * cabeçalhos (`http`/`https` do HTTPie, `curl -i`) é separada em status, cabeçalhos e corpo, e o corpo passa
 * pela mesma detecção. Funções puras.
 */

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }

export interface Table {
  columns: string[]
  rows: string[][]
}

/** Status e cabeçalhos de uma resposta HTTP vista na saída. */
export interface HttpResponse {
  /** `HTTP/1.1`, `HTTP/2`. */
  version: string
  status: number
  /** `OK`, `Not Found` (vazio no HTTP/2 do curl). */
  reason: string
  headers: [string, string][]
}

export type OutputData = (
  | { kind: 'json'; value: JsonValue /** Lista de objetos: dá para ver também como tabela. */; table: Table | null }
  | { kind: 'table'; source: 'csv' | 'tsv' | 'powershell'; table: Table }
  /** Resposta HTTP cujo corpo não é dado (HTML, texto, vazio): só os cabeçalhos, em tabela. */
  | { kind: 'table'; source: 'http'; table: Table }
) & { http?: HttpResponse }

/** Acima disso a saída não é analisada (o bloco não ganha o botão). */
export const MAX_DATA_CHARS = 4_000_000
/** Linhas guardadas numa tabela. */
export const MAX_ROWS = 20_000

/** O que tem na saída, ou `null` se não é dado. */
export function detectData(output: string): OutputData | null {
  const text = output.trim()
  if (text.length < 2 || text.length > MAX_DATA_CHARS) return null
  const http = splitHttpResponse(text)
  if (http) {
    const body = http.body.trim()
    const data = body.length >= 2 ? detectBody(body) : null
    if (data) return { ...data, http: http.response }
    if (http.response.headers.length === 0) return null
    return { kind: 'table', source: 'http', table: headersTable(http.response), http: http.response }
  }
  return detectBody(text)
}

function detectBody(text: string): OutputData | null {
  return detectJson(text) ?? detectNdjson(text) ?? detectPowerShellTable(text) ?? detectDelimited(text)
}

/** Rótulo do botão do bloco. */
export function dataLabel(view: OutputData): string {
  if (view.http) return `Ver a resposta ${statusText(view.http)}`
  if (view.kind === 'json') return 'Ver como árvore JSON'
  return view.source === 'powershell' ? 'Ver como tabela' : `Ver o ${view.source.toUpperCase()} como tabela`
}

/** `200 OK`, ou só `200` quando a resposta não traz o motivo. */
export function statusText(r: HttpResponse): string {
  return r.reason ? `${r.status} ${r.reason}` : String(r.status)
}

/** Faixa do status: 2xx ok, 3xx redirecionamento, 4xx erro do pedido, 5xx erro do servidor. */
export function statusTone(status: number): 'ok' | 'redirect' | 'client' | 'server' | 'info' {
  if (status >= 500) return 'server'
  if (status >= 400) return 'client'
  if (status >= 300) return 'redirect'
  if (status >= 200) return 'ok'
  return 'info'
}

export function headersTable(r: HttpResponse): Table {
  return { columns: ['Cabeçalho', 'Valor'], rows: r.headers.map(([k, v]) => [k, v]) }
}

const STATUS_LINE = /^(HTTP\/\d(?:\.\d)?) (\d{3})(?: (.*))?$/
const HEADER_LINE = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+):[ \t]*(.*)$/

/**
 * Separa a última resposta HTTP da saída. Ela começa numa linha de status (`HTTP/1.1 200 OK`) que abre a
 * saída ou vem depois de uma linha em branco: assim o `http -v` (pedido antes da resposta), o `--follow
 * --all` e o `100 Continue` do curl ficam com a resposta final. Os cabeçalhos vão até a primeira linha
 * em branco; o resto é o corpo. `null` se não há resposta ou se os cabeçalhos não têm a forma certa.
 */
export function splitHttpResponse(text: string): { response: HttpResponse; body: string } | null {
  const lines = text.split(/\r?\n/)
  let start = -1
  for (let i = 0; i < lines.length; i++) {
    if ((i === 0 || !lines[i - 1]?.trim()) && STATUS_LINE.test(lines[i]?.trimEnd() ?? '')) start = i
  }
  if (start < 0) return null
  const m = STATUS_LINE.exec(lines[start]?.trimEnd() ?? '')
  if (!m) return null
  const headers: [string, string][] = []
  let i = start + 1
  for (; i < lines.length; i++) {
    const line = lines[i]?.trimEnd() ?? ''
    if (!line) break
    const h = HEADER_LINE.exec(line)
    if (!h) return null
    headers.push([h[1] as string, (h[2] ?? '').trim()])
  }
  return {
    response: { version: m[1] as string, status: Number(m[2]), reason: (m[3] ?? '').trim(), headers },
    body: lines.slice(i + 1).join('\n'),
  }
}

function detectJson(text: string): OutputData | null {
  const first = text[0]
  if (first !== '{' && first !== '[') return null
  const last = text[text.length - 1]
  if ((first === '{' && last !== '}') || (first === '[' && last !== ']')) return null
  try {
    const value = JSON.parse(text) as JsonValue
    // `[]` e `{}` sozinhos não ajudam.
    if (Array.isArray(value) ? value.length === 0 : Object.keys(value ?? {}).length === 0) return null
    return { kind: 'json', value, table: Array.isArray(value) ? objectsTable(value) : null }
  } catch {
    return null
  }
}

function detectNdjson(text: string): OutputData | null {
  if (text[0] !== '{') return null
  const lines = text.split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) return null
  const values: JsonValue[] = []
  for (const l of lines) {
    try {
      values.push(JSON.parse(l) as JsonValue)
    } catch {
      return null
    }
  }
  return { kind: 'json', value: values, table: objectsTable(values) }
}

const isObject = (v: JsonValue): v is { [key: string]: JsonValue } =>
  v != null && typeof v === 'object' && !Array.isArray(v)

/** Texto de uma célula: valores simples como são, objetos e listas em JSON compacto. */
export function cellText(v: JsonValue | undefined): string {
  if (v === undefined) return ''
  if (v === null) return 'null'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/** Lista de objetos → tabela (colunas na ordem em que aparecem). `null` se nem todos são objetos. */
export function objectsTable(list: readonly JsonValue[]): Table | null {
  if (list.length === 0 || !list.every(isObject)) return null
  const columns: string[] = []
  const seen = new Set<string>()
  for (const o of list as { [key: string]: JsonValue }[])
    for (const k of Object.keys(o))
      if (!seen.has(k)) {
        seen.add(k)
        columns.push(k)
      }
  if (columns.length === 0) return null
  const rows = (list as { [key: string]: JsonValue }[])
    .slice(0, MAX_ROWS)
    .map((o) => columns.map((c) => cellText(o[c])))
  return { columns, rows }
}

/**
 * Tabela do PowerShell (Format-Table):
 * ```
 * Name     Id CPU
 * ----     -- ---
 * pwsh   1234 2,5
 * ```
 * As colunas saem dos traços: cada sequência de `-` marca uma coluna.
 */
function detectPowerShellTable(text: string): OutputData | null {
  const lines = text.split(/\r?\n/)
  const sep = lines.findIndex((l, i) => i > 0 && /^\s*-+(\s+-+)+\s*$/.test(l))
  if (sep < 1 || sep > 3) return null
  const spans = [...lines[sep].matchAll(/-+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length }))
  // Cada coluna vai até o começo da próxima (o texto pode passar dos traços quando a coluna é alinhada à direita).
  const cut = (line: string) =>
    spans.map((s, i) => {
      const from = i === 0 ? 0 : spans[i - 1].end
      const to = i === spans.length - 1 ? line.length : s.end
      return line.slice(from, to).trim()
    })
  const columns = cut(lines[sep - 1])
  const rows: string[][] = []
  for (let i = sep + 1; i < lines.length && rows.length < MAX_ROWS; i++) {
    if (!lines[i].trim()) {
      // Uma linha em branco depois das linhas encerra a tabela.
      if (rows.length) break
      continue
    }
    rows.push(cut(lines[i]))
  }
  if (rows.length === 0 || columns.some((c) => !c)) return null
  return { kind: 'table', source: 'powershell', table: { columns, rows } }
}

/** Divide uma linha de CSV respeitando aspas (`"a,b"` e `""` dentro delas). */
export function splitDelimited(line: string, delim: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (c === '"') quoted = false
      else cur += c
    } else if (c === '"' && cur === '') quoted = true
    else if (c === delim) {
      out.push(cur)
      cur = ''
    } else cur += c
  }
  out.push(cur)
  return out
}

/**
 * CSV (`,` ou `;`) ou TSV: todas as linhas com o mesmo número de campos, pelo menos 2 colunas e 2 linhas.
 * Texto corrido com vírgulas quase nunca tem a mesma contagem em todas as linhas.
 */
function detectDelimited(text: string): OutputData | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) return null
  for (const delim of ['\t', ',', ';']) {
    const head = splitDelimited(lines[0], delim)
    if (head.length < 2) continue
    const rows: string[][] = []
    let ok = true
    for (const l of lines.slice(1, MAX_ROWS + 1)) {
      const cells = splitDelimited(l, delim)
      if (cells.length !== head.length) {
        ok = false
        break
      }
      rows.push(cells)
    }
    if (!ok) continue
    // Cabeçalho com nomes curtos; frases longas indicam texto, não CSV.
    if (head.some((h) => h.length > 60) || head.every((h) => !h.trim())) continue
    return {
      kind: 'table',
      source: delim === '\t' ? 'tsv' : 'csv',
      table: { columns: head.map((h) => h.trim()), rows },
    }
  }
  return null
}

/** Ordena as linhas pela coluna: números como números, o resto em ordem alfabética (sem diferença de acento). */
export function sortRows(rows: readonly string[][], col: number, dir: 'asc' | 'desc'): string[][] {
  const numeric = (s: string) => {
    const t = s.trim().replace(/\s/g, '')
    if (!/^-?[\d.,]+%?$/.test(t)) return null
    // 1.234,5 (pt-BR) ou 1,234.5 (en): o último separador é o decimal.
    const lastDot = t.lastIndexOf('.')
    const lastComma = t.lastIndexOf(',')
    const normalized = lastComma > lastDot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
    const n = Number.parseFloat(normalized)
    return Number.isFinite(n) ? n : null
  }
  const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })
  const sign = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = a[col] ?? ''
    const y = b[col] ?? ''
    const nx = numeric(x)
    const ny = numeric(y)
    if (nx != null && ny != null) return (nx - ny) * sign
    return collator.compare(x, y) * sign
  })
}

/** Tabela em CSV (para copiar). */
export function tableToCsv(t: Table): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  return [t.columns, ...t.rows].map((r) => r.map(esc).join(',')).join('\n')
}
