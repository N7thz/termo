import { ChevronRight, Copy, X } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Scroller } from '../../lib/Scroller'
import {
  cellText,
  headersTable,
  type JsonValue,
  type OutputData,
  sortRows,
  statusText,
  statusTone,
  type Table,
  tableToCsv,
} from './dataView'

interface Props {
  command: string
  view: OutputData
  onCopy: (text: string) => void
  onClose: () => void
}

const toggle =
  'inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] text-muted hover:bg-surface-hover hover:text-text aria-pressed:bg-accent aria-pressed:text-on-accent'
const iconButton = 'grid size-6 place-items-center rounded-md text-muted hover:bg-surface-hover hover:text-text'
/** Linhas e filhos desenhados de uma vez (o resto fica atrás de "mostrar mais"). */
const PAGE = 500
const MAX_TABLE_ROWS = 2000

const TONE_COLOR = {
  ok: 'var(--tone-green, var(--text))',
  redirect: 'var(--tone-cyan, var(--text))',
  client: 'var(--tone-yellow, var(--text))',
  server: 'var(--tone-red, var(--text))',
  info: 'var(--muted)',
} as const

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * Saída do bloco como dados: JSON em árvore (recolher, filtrar, clique copia o valor e Ctrl+clique o caminho)
 * ou tabela (ordenar pela coluna, filtrar, copiar como CSV). Lista de objetos em JSON alterna entre os dois.
 */
export function DataViewer({ command, view, onCopy, onClose }: Props) {
  const table = view.kind === 'table' ? view.table : view.table
  /** Cabeçalhos da resposta HTTP como aba própria; quando o corpo não é dado, a tabela já são eles. */
  const headers = view.http && !(view.kind === 'table' && view.source === 'http') ? headersTable(view.http) : null
  const [mode, setMode] = useState<'tree' | 'table' | 'headers'>(view.kind === 'json' ? 'tree' : 'table')
  const shownTable = mode === 'headers' ? headers : table
  const tone = view.http ? TONE_COLOR[statusTone(view.http.status)] : null
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => inputRef.current?.focus(), [])
  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(null), 1400)
    return () => window.clearTimeout(t)
  }, [copied])

  const copy = (text: string, what: string) => {
    onCopy(text)
    setCopied(what)
  }

  return (
    <section
      aria-label="Saída como dados"
      className="absolute inset-x-4 top-2 bottom-2 z-10 flex animate-pop-in flex-col overflow-hidden rounded-[10px] border border-hairline bg-material-thick shadow-pop backdrop-blur-[28px] motion-reduce:animate-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          if (query) setQuery('')
          else onClose()
        }
      }}
    >
      <div className="flex items-center gap-1 p-1 pl-2">
        {view.http && tone && (
          <span
            className="inline-flex h-6 flex-none items-center gap-1.5 rounded-md px-1.5 font-mono text-[11.5px] tabular-nums"
            style={{ color: tone, background: `color-mix(in srgb, ${tone} 14%, transparent)` }}
            title={`${view.http.version} ${statusText(view.http)} · ${view.http.headers.length} cabeçalhos`}
          >
            <span aria-hidden className="size-1.5 rounded-full" style={{ background: tone }} />
            {statusText(view.http)}
          </span>
        )}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Filtrar ${command.length > 40 ? `${command.slice(0, 40)}…` : command}`}
          aria-label="Filtro"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-text outline-none placeholder:text-muted"
        />
        <span className="px-1 text-[11px] text-muted" aria-live="polite">
          {copied ?? ''}
        </span>
        {((view.kind === 'json' && table) || headers) && (
          <fieldset className="m-0 flex items-center gap-0.5 border-0 p-0" aria-label="Ver como">
            {view.kind === 'json' && (
              <button type="button" className={toggle} aria-pressed={mode === 'tree'} onClick={() => setMode('tree')}>
                Árvore
              </button>
            )}
            {table && (
              <button type="button" className={toggle} aria-pressed={mode === 'table'} onClick={() => setMode('table')}>
                Tabela
              </button>
            )}
            {headers && (
              <button
                type="button"
                className={toggle}
                aria-pressed={mode === 'headers'}
                onClick={() => setMode('headers')}
              >
                Cabeçalhos
              </button>
            )}
          </fieldset>
        )}
        <button
          type="button"
          className={iconButton}
          title={mode === 'tree' ? 'Copiar o JSON formatado' : 'Copiar como CSV'}
          aria-label={mode === 'tree' ? 'Copiar o JSON formatado' : 'Copiar como CSV'}
          onClick={() =>
            mode !== 'tree' && shownTable
              ? copy(tableToCsv(shownTable), 'CSV copiado')
              : view.kind === 'json' && copy(JSON.stringify(view.value, null, 2), 'JSON copiado')
          }
        >
          <Copy className="size-3.5" />
        </button>
        <button type="button" className={iconButton} title="Fechar (Esc)" aria-label="Fechar" onClick={onClose}>
          <X className="size-3.5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 border-hairline border-t">
        {mode !== 'tree' && shownTable ? (
          <TableView key={mode} table={shownTable} query={query} onCopy={copy} />
        ) : view.kind === 'json' ? (
          <TreeView value={view.value} query={query} onCopy={copy} />
        ) : null}
      </div>
    </section>
  )
}

function TableView({
  table,
  query,
  onCopy,
}: {
  table: Table
  query: string
  onCopy: (text: string, what: string) => void
}) {
  const [sort, setSort] = useState<{ col: number; dir: 'asc' | 'desc' } | null>(null)
  const rows = useMemo(() => {
    const q = norm(query.trim())
    const filtered = q ? table.rows.filter((r) => r.some((c) => norm(c).includes(q))) : table.rows
    return sort ? sortRows(filtered, sort.col, sort.dir) : filtered
  }, [table, query, sort])
  const shown = rows.slice(0, MAX_TABLE_ROWS)
  const next = (col: number) =>
    setSort((s) => (s?.col !== col ? { col, dir: 'asc' } : s.dir === 'asc' ? { col, dir: 'desc' } : null))

  return (
    <div className="flex h-full flex-col">
      <Scroller className="min-h-0 flex-1">
        <table className="w-max min-w-full border-collapse font-mono text-[12px] text-text">
          <thead className="sticky top-0 bg-surface">
            <tr>
              {table.columns.map((c, i) => (
                <th
                  // biome-ignore lint/suspicious/noArrayIndexKey: colunas podem repetir o nome.
                  key={`${c}-${i}`}
                  scope="col"
                  aria-sort={sort?.col === i ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className="border-hairline border-b p-0 text-left font-semibold"
                >
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center gap-1 px-2.5 py-1.5 text-left hover:bg-surface-hover"
                    onClick={() => next(i)}
                    title="Ordenar por esta coluna"
                  >
                    {c}
                    <span aria-hidden className="text-muted">
                      {sort?.col === i ? (sort.dir === 'asc' ? '↑' : '↓') : ''}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, ri) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: linhas sem id; a lista é refeita a cada filtro.
              <tr key={ri} className="even:bg-[color-mix(in_srgb,var(--text)_3%,transparent)] hover:bg-surface-hover">
                {r.map((cell, ci) => (
                  <td
                    // biome-ignore lint/suspicious/noArrayIndexKey: posição da célula na linha.
                    key={ci}
                    className="max-w-[40ch] border-hairline border-b p-0 align-top"
                  >
                    <button
                      type="button"
                      className="block w-full cursor-copy truncate px-2.5 py-1 text-left"
                      title={`${cell}\nClique para copiar`}
                      onClick={() => onCopy(cell, 'Célula copiada')}
                    >
                      {cell}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Scroller>
      <p className="m-0 border-hairline border-t px-3 py-1 text-[11px] text-muted tabular-nums">
        {rows.length === table.rows.length
          ? `${table.rows.length} ${table.rows.length === 1 ? 'linha' : 'linhas'}`
          : `${rows.length} de ${table.rows.length} linhas`}
        {rows.length > shown.length && ` · mostrando as primeiras ${shown.length} (Copiar leva todas)`}
        {' · clique no cabeçalho para ordenar e numa célula para copiar'}
      </p>
    </div>
  )
}

type Path = (string | number)[]

/** Caminho no formato do jq: `.items[3].name`. */
export function pathText(path: Path): string {
  if (path.length === 0) return '.'
  return path
    .map((p) => (typeof p === 'number' ? `[${p}]` : /^[A-Za-z_]\w*$/.test(p) ? `.${p}` : `[${JSON.stringify(p)}]`))
    .join('')
    .replace(/^\[/, '.[')
}

/** O nó ou algum descendente bate com o filtro (na chave ou no valor). */
function matches(key: string, value: JsonValue, q: string): boolean {
  if (norm(key).includes(q)) return true
  if (value === null || typeof value !== 'object') return norm(String(value)).includes(q)
  return Object.entries(value).some(([k, v]) => matches(k, v as JsonValue, q))
}

function TreeView({
  value,
  query,
  onCopy,
}: {
  value: JsonValue
  query: string
  onCopy: (text: string, what: string) => void
}) {
  const q = norm(query.trim())
  return (
    <Scroller className="h-full">
      <div className="px-2 py-1.5 font-mono text-[12px] leading-[1.6] text-text">
        <Node name={null} value={value} path={[]} depth={0} q={q} onCopy={onCopy} />
      </div>
      <p className="m-0 px-3 pb-2 text-[11px] text-muted">Clique copia o valor · Ctrl+clique copia o caminho (jq)</p>
    </Scroller>
  )
}

const valueColor = (v: JsonValue) =>
  typeof v === 'string'
    ? 'var(--tone-green, var(--text))'
    : typeof v === 'number'
      ? 'var(--tone-cyan, var(--text))'
      : typeof v === 'boolean'
        ? 'var(--tone-magenta, var(--text))'
        : 'var(--muted)'

function Node({
  name,
  value,
  path,
  depth,
  q,
  onCopy,
}: {
  name: string | number | null
  value: JsonValue
  path: Path
  depth: number
  q: string
  onCopy: (text: string, what: string) => void
}) {
  const isBranch = value !== null && typeof value === 'object'
  const [open, setOpen] = useState(depth < 2)
  const [limit, setLimit] = useState(PAGE)
  const expanded = open || (q !== '' && isBranch)
  const keyLabel: ReactNode =
    name === null ? null : (
      <span className="text-muted">
        {typeof name === 'number' ? name : JSON.stringify(name)}
        <span className="opacity-60">: </span>
      </span>
    )
  const onClick = (e: { ctrlKey: boolean; metaKey: boolean }, text: string) => {
    if (e.ctrlKey || e.metaKey) onCopy(pathText(path), `Caminho ${pathText(path)} copiado`)
    else onCopy(text, 'Valor copiado')
  }

  if (!isBranch) {
    return (
      <button
        type="button"
        className="block w-full cursor-copy truncate rounded-sm text-left hover:bg-surface-hover"
        style={{ paddingLeft: depth * 14 + 14 }}
        title={`${pathText(path)}\nClique: copiar o valor · Ctrl+clique: copiar o caminho`}
        onClick={(e) => onClick(e, cellText(value))}
      >
        {keyLabel}
        <span style={{ color: valueColor(value) }}>{JSON.stringify(value)}</span>
      </button>
    )
  }

  const entries: [string | number, JsonValue][] = Array.isArray(value)
    ? value.map((v, i) => [i, v])
    : Object.entries(value)
  const visible = q ? entries.filter(([k, v]) => matches(String(k), v, q)) : entries
  const [openBr, closeBr] = Array.isArray(value) ? ['[', ']'] : ['{', '}']
  return (
    <div>
      <button
        type="button"
        className="flex w-full items-center rounded-sm text-left hover:bg-surface-hover"
        style={{ paddingLeft: depth * 14 }}
        aria-expanded={expanded}
        title={`${pathText(path)}\nClique: abrir/fechar · Ctrl+clique: copiar o caminho`}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey) onCopy(pathText(path), `Caminho ${pathText(path)} copiado`)
          else setOpen((o) => !o)
        }}
      >
        <ChevronRight
          aria-hidden
          className={`size-3.5 flex-none text-muted transition-transform motion-reduce:transition-none ${expanded ? 'rotate-90' : ''}`}
        />
        {keyLabel}
        <span className="text-muted">
          {openBr}
          {!expanded && ` ${entries.length} ${Array.isArray(value) ? 'itens' : 'chaves'} ${closeBr}`}
        </span>
      </button>
      {expanded && (
        <>
          {visible.slice(0, limit).map(([k, v]) => (
            <Node key={k} name={k} value={v} path={[...path, k]} depth={depth + 1} q={q} onCopy={onCopy} />
          ))}
          {visible.length > limit && (
            <button
              type="button"
              className="block rounded-sm text-left text-muted hover:text-text"
              style={{ paddingLeft: (depth + 1) * 14 + 14 }}
              onClick={() => setLimit((l) => l + PAGE)}
            >
              … mais {visible.length - limit}
            </button>
          )}
          <div className="text-muted" style={{ paddingLeft: depth * 14 + 14 }}>
            {closeBr}
          </div>
        </>
      )}
    </div>
  )
}
