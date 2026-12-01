import { ArrowDownAZ, Check, ChevronRight, Copy, FileCode, ListTree } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Scroller } from '../../lib/Scroller'
import { cellText, type JsonValue } from './dataView'
import {
  countMatches,
  entriesOf,
  formatJson,
  highlightRange,
  type JsonType,
  jsonSummary,
  leafText,
  matches,
  norm,
  type Path,
  pathText,
  typeOf,
} from './jsonTreeModel'

/**
 * Árvore JSON no estilo do Lumi (D:\estudos\json-viewer): guias de indentação e colchetes com a cor do
 * nível, chaves entre aspas, vírgulas, prévia do nó recolhido, busca destacada com contagem, profundidade
 * (1–4, ∞), chaves em A→Z, texto puro, filtro por tipo, copiar em cada linha e o caminho no rodapé.
 * As cores são os tons do tema do Termo (`--tone-*`), nunca hex fixo.
 */

/** Cores dos níveis (o "indent rainbow"), em ordem. */
const RAINBOW = ['--tone-red', '--tone-yellow', '--tone-green', '--tone-cyan', '--tone-blue', '--tone-magenta']
const levelColor = (depth: number) => `var(${RAINBOW[depth % RAINBOW.length]}, var(--muted))`

const TYPE_COLOR: Record<JsonType, string> = {
  string: 'var(--tone-green, var(--text))',
  number: 'var(--tone-cyan, var(--text))',
  boolean: 'var(--tone-magenta, var(--text))',
  null: 'var(--muted)',
  object: 'var(--muted)',
  array: 'var(--muted)',
}
const KEY_COLOR = 'var(--tone-blue, var(--text))'

const TYPE_FILTERS: { type: JsonType; label: string }[] = [
  { type: 'string', label: 'str' },
  { type: 'number', label: 'num' },
  { type: 'boolean', label: 'bool' },
  { type: 'null', label: 'null' },
  { type: 'object', label: '{ }' },
  { type: 'array', label: '[ ]' },
]
const DEPTHS = [1, 2, 3, 4, Number.POSITIVE_INFINITY]
/** Filhos desenhados de uma vez (o resto fica atrás de "mais N"). */
const PAGE = 500
const INDENT = 14

const chip =
  'inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] text-muted hover:bg-surface-hover hover:text-text aria-pressed:bg-accent aria-pressed:text-on-accent'

interface Ctx {
  q: string
  hidden: ReadonlySet<JsonType>
  sortKeys: boolean
  openDepth: number
  onCopy: (text: string, what: string) => void
  onHover: (path: Path) => void
}

interface Props {
  value: JsonValue
  query: string
  onCopy: (text: string, what: string) => void
}

export function JsonTree({ value, query, onCopy }: Props) {
  const [openDepth, setOpenDepth] = useState(2)
  const [sortKeys, setSortKeys] = useState(false)
  const [raw, setRaw] = useState(false)
  const [hidden, setHidden] = useState<ReadonlySet<JsonType>>(new Set())
  const q = norm(query.trim())
  const summary = useMemo(() => jsonSummary(value), [value])
  const found = useMemo(() => countMatches(value, q), [value, q])
  /** O rodapé guarda o caminho sob o mouse sozinho, para o passar do mouse não redesenhar a árvore. */
  const footer = useRef<(p: Path) => void>(() => undefined)

  const ctx: Ctx = { q, hidden, sortKeys, openDepth, onCopy, onHover: (p) => footer.current(p) }
  const toggleType = (t: JsonType) =>
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(t)) next.delete(t)
      else next.add(t)
      return next
    })

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-hairline border-b px-2 py-1">
        <span className="flex items-center gap-1 text-[11px] text-muted tabular-nums">
          <span className="rounded border border-hairline px-1.5 py-px">
            {summary.type === 'array' ? 'Lista' : summary.type === 'object' ? 'Objeto' : summary.type}
          </span>
          {(summary.type === 'array' || summary.type === 'object') && (
            <span className="rounded border border-hairline px-1.5 py-px">
              {summary.count} {summary.type === 'array' ? 'itens' : 'chaves'}
            </span>
          )}
          <span className="rounded border border-hairline px-1.5 py-px">{summary.size}</span>
          {q && (
            <span aria-live="polite" className="pl-1">
              {found} {found === 1 ? 'resultado' : 'resultados'}
            </span>
          )}
        </span>
        <span className="flex-1" />
        {!raw && (
          <fieldset className="m-0 flex items-center gap-0.5 border-0 p-0" aria-label="Esconder por tipo">
            {TYPE_FILTERS.map(({ type, label }) => {
              const off = hidden.has(type)
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={!off}
                  title={off ? `Mostrar ${label}` : `Esconder ${label}`}
                  onClick={() => toggleType(type)}
                  className="h-5 rounded px-1.5 font-mono text-[10.5px] transition-opacity motion-reduce:transition-none"
                  style={{
                    color: TYPE_COLOR[type],
                    opacity: off ? 0.35 : 1,
                    textDecoration: off ? 'line-through' : 'none',
                    background: off ? 'transparent' : `color-mix(in srgb, ${TYPE_COLOR[type]} 12%, transparent)`,
                  }}
                >
                  {label}
                </button>
              )
            })}
          </fieldset>
        )}
        {!raw && (
          <fieldset
            className="m-0 flex items-center overflow-hidden rounded-md border border-hairline p-0"
            aria-label="Abrir até o nível"
          >
            {DEPTHS.map((d) => {
              const label = Number.isFinite(d) ? String(d) : '∞'
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={openDepth === d}
                  title={Number.isFinite(d) ? `Abrir até o nível ${d}` : 'Abrir tudo'}
                  onClick={() => setOpenDepth(d)}
                  className="grid h-6 w-6 place-items-center text-[11.5px] text-muted hover:bg-surface-hover hover:text-text aria-pressed:bg-accent aria-pressed:text-on-accent"
                >
                  {label}
                </button>
              )
            })}
          </fieldset>
        )}
        <button
          type="button"
          className={chip}
          aria-pressed={sortKeys}
          title={sortKeys ? 'Ordem original das chaves' : 'Chaves em ordem alfabética'}
          onClick={() => setSortKeys((s) => !s)}
        >
          <ArrowDownAZ className="size-3.5" />
          A→Z
        </button>
        <button
          type="button"
          className={chip}
          aria-pressed={raw}
          title={raw ? 'Ver como árvore' : 'Ver o JSON formatado'}
          onClick={() => setRaw((r) => !r)}
        >
          {raw ? <ListTree className="size-3.5" /> : <FileCode className="size-3.5" />}
          {raw ? 'Árvore' : 'Texto'}
        </button>
      </div>

      {raw ? (
        <Scroller className="min-h-0 flex-1">
          <pre className="m-0 px-3 py-2 font-mono text-[12px] leading-[1.6] text-text">
            {formatJson(value, sortKeys)}
          </pre>
        </Scroller>
      ) : (
        <Scroller className="min-h-0 flex-1">
          <div className="px-2 py-1.5 font-mono text-[12px] leading-[1.6] text-text">
            {/* Trocar a profundidade abre a árvore de novo nesse nível. */}
            <Node key={openDepth} name={null} value={value} path={[]} depth={0} last ctx={ctx} />
          </div>
        </Scroller>
      )}
      <PathFooter target={footer} onCopy={onCopy} />
    </div>
  )
}

function PathFooter({
  target,
  onCopy,
}: {
  /** Onde a árvore chama para mostrar o caminho (o rodapé põe o próprio setter aqui). */
  target: { current: (p: Path) => void }
  onCopy: (text: string, what: string) => void
}) {
  const [path, setPath] = useState<Path>([])
  useEffect(() => {
    target.current = (p) => setPath(p)
    return () => {
      target.current = () => undefined
    }
  }, [target])
  const text = pathText(path)
  return (
    <div className="flex items-center gap-2 border-hairline border-t px-3 py-1 text-[11px]">
      <span className="text-muted">caminho</span>
      <span className="min-w-0 flex-1 truncate font-mono" style={{ color: KEY_COLOR }} title={text}>
        {text}
      </span>
      <button
        type="button"
        className="text-muted hover:text-text"
        onClick={() => onCopy(text, `Caminho ${text} copiado`)}
      >
        Copiar
      </button>
      <span className="hidden text-muted sm:inline">· clique copia o valor · Ctrl+clique, o caminho</span>
    </div>
  )
}

/** Guias verticais, uma por nível acima do nó, na cor de cada nível. */
function Guides({ depth }: { depth: number }) {
  return (
    <>
      {Array.from({ length: depth }, (_, i) => {
        const c = `color-mix(in srgb, ${levelColor(i)} 45%, transparent)`
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: as guias são só a posição do nível.
            key={i}
            aria-hidden
            className="flex-none self-stretch"
            style={{ width: INDENT, background: `linear-gradient(${c}, ${c}) center / 1px 100% no-repeat` }}
          />
        )
      })}
    </>
  )
}

function Highlight({ text, q }: { text: string; q: string }) {
  const r = highlightRange(text, q)
  if (!r) return <>{text}</>
  return (
    <>
      {text.slice(0, r[0])}
      <mark
        className="rounded-[2px] px-px text-inherit"
        style={{ background: 'color-mix(in srgb, var(--tone-yellow, var(--accent)) 35%, transparent)' }}
      >
        {text.slice(r[0], r[1])}
      </mark>
      {text.slice(r[1])}
    </>
  )
}

function KeyLabel({ name, q }: { name: string | number | null; q: string }) {
  if (name === null) return null
  return (
    <>
      {typeof name === 'number' ? (
        <span className="text-[11px] text-muted">{name}</span>
      ) : (
        <span style={{ color: KEY_COLOR }}>
          "<Highlight text={name} q={q} />"
        </span>
      )}
      <span className="mr-1 text-muted opacity-70">:</span>
    </>
  )
}

const Comma = ({ last }: { last: boolean }) => (last ? null : <span className="text-muted opacity-70">,</span>)

function CopyButton({ onClick }: { onClick: () => void }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = window.setTimeout(() => setDone(false), 1400)
    return () => window.clearTimeout(t)
  }, [done])
  return (
    <button
      type="button"
      tabIndex={-1}
      title="Copiar como JSON"
      aria-label="Copiar como JSON"
      className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-1 rounded px-1.5 py-px font-sans text-[10.5px] text-muted opacity-0 hover:bg-surface hover:text-text group-hover:opacity-100 focus-visible:opacity-100"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
        setDone(true)
      }}
    >
      {done ? <Check className="size-3" /> : <Copy className="size-3" />}
      {done ? 'copiado' : 'copiar'}
    </button>
  )
}

const rowClass = 'group relative flex min-h-[20px] items-stretch rounded-sm pr-16 hover:bg-surface-hover'

function Node({
  name,
  value,
  path,
  depth,
  last,
  ctx,
}: {
  name: string | number | null
  value: JsonValue
  path: Path
  depth: number
  last: boolean
  ctx: Ctx
}) {
  const type = typeOf(value)
  const isBranch = type === 'object' || type === 'array'
  const [open, setOpen] = useState(depth < ctx.openDepth)
  const [limit, setLimit] = useState(PAGE)
  if (ctx.hidden.has(type)) return null
  const where = pathText(path)
  const hover = () => ctx.onHover(path)
  const copyPath = () => ctx.onCopy(where, `Caminho ${where} copiado`)

  if (!isBranch) {
    return (
      <div className={rowClass}>
        <Guides depth={depth} />
        <span aria-hidden className="w-3.5 flex-none" />
        <button
          type="button"
          onMouseEnter={hover}
          onFocus={hover}
          className="min-w-0 flex-1 cursor-copy truncate text-left"
          title={`${where}\nClique: copiar o valor · Ctrl+clique: copiar o caminho`}
          onClick={(e) => (e.ctrlKey || e.metaKey ? copyPath() : ctx.onCopy(cellText(value), 'Valor copiado'))}
        >
          <KeyLabel name={name} q={ctx.q} />
          <span style={{ color: TYPE_COLOR[type] }}>
            {type === 'string' && '"'}
            <Highlight text={leafText(value)} q={ctx.q} />
            {type === 'string' && '"'}
          </span>
          <Comma last={last} />
        </button>
        <CopyButton onClick={() => ctx.onCopy(cellText(value), 'Valor copiado')} />
      </div>
    )
  }

  const entries = entriesOf(value, ctx.sortKeys)
  const visible = ctx.q ? entries.filter(([k, v]) => matches(String(k), v, ctx.q)) : entries
  const expanded = open || (ctx.q !== '' && visible.length > 0)
  const [openBr, closeBr] = type === 'array' ? ['[', ']'] : ['{', '}']
  const color = levelColor(depth)
  const preview = `${entries.length} ${type === 'array' ? (entries.length === 1 ? 'item' : 'itens') : entries.length === 1 ? 'chave' : 'chaves'}`

  return (
    <div>
      <div className={rowClass}>
        <Guides depth={depth} />
        <button
          type="button"
          onMouseEnter={hover}
          onFocus={hover}
          className="flex min-w-0 flex-1 items-center text-left"
          aria-expanded={expanded}
          title={`${where}\nClique: abrir/fechar · Ctrl+clique: copiar o caminho`}
          onClick={(e) => (e.ctrlKey || e.metaKey ? copyPath() : setOpen((o) => !o))}
        >
          <ChevronRight
            aria-hidden
            className={`size-3.5 flex-none text-muted transition-transform motion-reduce:transition-none ${expanded ? 'rotate-90' : ''}`}
          />
          <span className="truncate">
            <KeyLabel name={name} q={ctx.q} />
            <span style={{ color }}>{openBr}</span>
            {!expanded && (
              <>
                <span className="mx-1 text-[11px] text-muted">{preview}</span>
                <span style={{ color }}>{closeBr}</span>
                <Comma last={last} />
              </>
            )}
          </span>
        </button>
        <CopyButton onClick={() => ctx.onCopy(formatJson(value, ctx.sortKeys), 'JSON copiado')} />
      </div>
      {expanded && (
        <>
          {visible.slice(0, limit).map(([k, v], i) => (
            <Node
              key={k}
              name={k}
              value={v}
              path={[...path, k]}
              depth={depth + 1}
              last={i === Math.min(visible.length, limit) - 1 && visible.length <= limit}
              ctx={ctx}
            />
          ))}
          {visible.length > limit && (
            <div className={rowClass}>
              <Guides depth={depth + 1} />
              <button
                type="button"
                className="pl-3.5 text-left text-muted hover:text-text"
                onClick={() => setLimit((l) => l + PAGE)}
              >
                … mais {visible.length - limit}
              </button>
            </div>
          )}
          <div className={rowClass}>
            <Guides depth={depth} />
            <span aria-hidden className="w-3.5 flex-none" />
            <span>
              <span style={{ color }}>{closeBr}</span>
              <Comma last={last} />
            </span>
          </div>
        </>
      )}
    </div>
  )
}
