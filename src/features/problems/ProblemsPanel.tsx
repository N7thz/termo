import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover'
import { CircleX, ScrollText, Sparkles, Trash2, TriangleAlert } from 'lucide-react'
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { Scroller } from '../../lib/Scroller'
import { problemsSummary } from './parse'
import { clearProblems, countProblems, type Problem, type TabProblems, useProblems } from './store'

/** Evento de `window` que abre o painel (atalho Ctrl+Shift+M e paleta). */
export const OPEN_PROBLEMS_EVENT = 'termo:open-problems'

interface Props {
  /** Classe do botão (o mesmo item da barra inferior). */
  className: string
  /** Leva à aba (a rolagem até a linha espera ela aparecer). */
  onOpenTab: (key: number) => void
  /** Manda o pedido de correção ao Claude Code da pasta, com Enter. */
  onFix: (text: string, cwd: string | null) => void
}

const PANEL =
  'm-0 flex max-h-[min(520px,75vh)] w-[min(520px,calc(100vw-24px))] origin-(--transform-origin) flex-col overflow-hidden rounded-[12px] border border-hairline bg-material-thick p-0 text-text shadow-pop backdrop-blur-[28px] backdrop-saturate-180 outline-none [transition:opacity_120ms_ease-out,scale_160ms_var(--spring-soft)] data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-starting-style:scale-[0.97] data-starting-style:opacity-0 reduced-transparency:bg-surface reduced-transparency:backdrop-blur-none motion-reduce:scale-100'
const ICON_BUTTON =
  'inline-flex size-7 flex-none cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'

interface Row {
  tabKey: number
  tab: string
  command: string
  cwd: string | null
  problem: Problem
}

interface Section {
  /** Arquivo (como a ferramenta escreveu) ou, sem arquivo, o comando. */
  title: string
  detail: string
  rows: Row[]
}

const lastPart = (p: string) => p.split(/[\\/]/).pop() ?? p

/** Agrupa por arquivo, como o painel do VS Code; problemas sem arquivo ficam sob o comando que os mostrou. */
function sections(all: ReadonlyMap<number, TabProblems>, query: string): Section[] {
  const q = query.trim().toLowerCase()
  const map = new Map<string, Section>()
  for (const t of all.values()) {
    for (const g of t.groups) {
      for (const p of g.problems) {
        if (q && !`${p.message} ${p.file ?? ''} ${p.code ?? ''} ${g.command}`.toLowerCase().includes(q)) continue
        const id = p.file ? `f:${g.cwd ?? ''}|${p.file}` : `c:${t.key}|${g.command}`
        let s = map.get(id)
        if (!s) {
          s = p.file
            ? { title: lastPart(p.file), detail: p.file, rows: [] }
            : { title: g.command, detail: t.tab, rows: [] }
          map.set(id, s)
        }
        s.rows.push({ tabKey: t.key, tab: t.tab, command: g.command, cwd: g.cwd, problem: p })
      }
    }
  }
  const list = [...map.values()]
  for (const s of list)
    s.rows.sort(
      (a, b) =>
        (a.problem.severity === b.problem.severity ? 0 : a.problem.severity === 'error' ? -1 : 1) ||
        (a.problem.line ?? 0) - (b.problem.line ?? 0),
    )
  // Arquivos com erro primeiro.
  const errors = (s: Section) => s.rows.filter((r) => r.problem.severity === 'error').length
  return list.sort((a, b) => errors(b) - errors(a) || a.title.localeCompare(b.title))
}

const where = (p: Problem) =>
  p.file ? `${p.file}${p.line ? `:${p.line}${p.column ? `:${p.column}` : ''}` : ''}` : null

/** Texto do pedido ao Claude Code para um ou vários problemas. */
export function fixRequest(rows: readonly Row[]): string {
  const lines = rows.slice(0, 30).map(({ problem: p }) => {
    const pos = where(p)
    return `- ${p.severity === 'error' ? 'erro' : 'aviso'}${p.code ? ` ${p.code}` : ''}${pos ? ` em ${pos}` : ''}: ${p.message}`
  })
  const commands = [...new Set(rows.map((r) => r.command))].map((c) => `\`${c}\``).join(', ')
  const more = rows.length > 30 ? `\n(e mais ${rows.length - 30})` : ''
  return `${rows.length === 1 ? 'Corrija este problema' : 'Corrija estes problemas'}, apontados por ${commands}:\n${lines.join('\n')}${more}\nDepois rode o comando de novo para conferir.`
}

/**
 * Problemas de todas as abas (erros e avisos de compiladores, linters e exceções achados na saída dos comandos):
 * botão na barra inferior com a contagem e o painel agrupado por arquivo. Clique abre no VS Code na linha; os
 * botões levam à linha na saída e mandam o problema ao Claude Code.
 */
export function ProblemsPanel({ className, onOpenTab, onFix }: Props) {
  const all = useProblems()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { errors, warnings } = countProblems(all)
  const shown = useMemo(() => sections(all, query), [all, query])
  const rows = shown.flatMap((s) => s.rows)

  useEffect(() => {
    const onOpen = () => setOpen((o) => !o)
    window.addEventListener(OPEN_PROBLEMS_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_PROBLEMS_EVENT, onOpen)
  }, [])

  const reveal = (r: Row) => {
    setOpen(false)
    onOpenTab(r.tabKey)
    window.setTimeout(() => r.problem.reveal(), 60)
  }
  const openFile = (r: Row) => {
    const p = r.problem
    if (!p.file) return reveal(r)
    setOpen(false)
    void ipc.openInEditor(p.file, p.line, p.column, r.cwd).catch(() => reveal(r))
  }
  const fix = (list: Row[]) => {
    if (!list.length) return
    setOpen(false)
    onFix(fixRequest(list), list[0].cwd)
  }

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-problem-row]') ?? [])
    if (!items.length) return
    e.preventDefault()
    const i = items.findIndex((r) => r.contains(document.activeElement))
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : e.key === 'ArrowDown'
            ? Math.min(items.length - 1, i + 1)
            : i <= 0
              ? -1
              : i - 1
    if (next < 0) inputRef.current?.focus()
    else items[next].focus()
  }

  const total = errors + warnings
  const summary = problemsSummary(errors, warnings)
  const errorRows = rows.filter((r) => r.problem.severity === 'error')

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger
        className={`${className} tabular-nums`}
        title={`${summary} na saída das abas · clique para ver (Ctrl+Shift+M)`}
        aria-label={`Problemas: ${summary}`}
      >
        <CircleX
          aria-hidden
          size={13}
          className="flex-none"
          style={errors ? { color: 'var(--tone-red, var(--accent))' } : undefined}
        />
        <span className={errors ? 'text-text' : ''}>{errors}</span>
        <TriangleAlert
          aria-hidden
          size={13}
          className="ml-0.5 flex-none"
          style={warnings ? { color: 'var(--tone-yellow, var(--accent))' } : undefined}
        />
        <span className={warnings ? 'text-text' : ''}>{warnings}</span>
      </PopoverTrigger>
      <PopoverContent
        role="dialog"
        className={PANEL}
        side="top"
        align="end"
        sideOffset={6}
        collisionPadding={8}
        initialFocus={() => inputRef.current ?? undefined}
      >
        <div className="flex items-center gap-2 border-b border-hairline px-3 py-2">
          <PopoverTitle className="m-0 flex-none text-[13px] font-semibold">Problemas</PopoverTitle>
          <span className="flex-1 truncate text-[11.5px] text-muted">{summary}</span>
          {errorRows.length > 0 && (
            <button
              type="button"
              className="inline-flex h-7 flex-none cursor-pointer items-center gap-1.5 rounded-md px-2 text-[12px] text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              title="Manda os erros listados ao Claude Code da pasta"
              onClick={() => fix(errorRows)}
            >
              <Sparkles aria-hidden size={13} /> Corrigir {errorRows.length === 1 ? 'o erro' : 'os erros'}
            </button>
          )}
          {total > 0 && (
            <button
              type="button"
              className={ICON_BUTTON}
              aria-label="Limpar a lista"
              title="Limpar a lista (os próximos comandos voltam a preencher)"
              onClick={() => clearProblems()}
            >
              <Trash2 aria-hidden size={13} />
            </button>
          )}
        </div>
        {total > 0 && (
          <div className="border-b border-hairline px-2 py-1.5">
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  listRef.current?.querySelector<HTMLElement>('[data-problem-row]')?.focus()
                } else if (e.key === 'Escape' && query) {
                  e.stopPropagation()
                  setQuery('')
                }
              }}
              placeholder="Filtrar por texto, arquivo ou código"
              aria-label="Filtrar os problemas"
              className="h-7 w-full rounded-md border border-border bg-surface px-2 text-[12.5px] text-text outline-none placeholder:text-muted focus-visible:border-accent"
            />
          </div>
        )}
        <Scroller className="min-h-0 flex-1">
          {/* biome-ignore lint/a11y/noStaticElementInteractions: só repassa as setas entre as linhas. */}
          <div ref={listRef} className="flex flex-col gap-1 p-1.5" onKeyDown={onListKey}>
            {total === 0 ? (
              <p className="m-0 px-2 py-6 text-center text-[12.5px] text-muted">
                Nenhum problema. Erros e avisos de compiladores, linters e testes (tsc, cargo, eslint, biome, Python,
                Node) aparecem aqui quando um comando termina.
              </p>
            ) : shown.length === 0 ? (
              <p className="m-0 px-2 py-6 text-center text-[12.5px] text-muted">Nada com “{query}”.</p>
            ) : (
              shown.map((s) => (
                <section key={`${s.detail}|${s.title}`} aria-label={s.detail}>
                  <h3
                    className="m-0 flex min-w-0 items-baseline gap-1.5 px-2 pt-1 pb-0.5 text-[12px] font-semibold"
                    title={s.detail}
                  >
                    <span className="min-w-0 truncate">{s.title}</span>
                    {s.detail !== s.title && (
                      <span className="min-w-0 truncate font-normal text-muted">{s.detail}</span>
                    )}
                    <span className="ml-auto flex-none font-normal text-muted tabular-nums">{s.rows.length}</span>
                  </h3>
                  <ul className="m-0 flex list-none flex-col gap-px p-0">
                    {s.rows.map((r, i) => {
                      const p = r.problem
                      const Icon = p.severity === 'error' ? CircleX : TriangleAlert
                      return (
                        // biome-ignore lint/suspicious/noArrayIndexKey: a lista é refeita inteira a cada relatório.
                        <li key={i} className="group flex items-center gap-1 rounded-md pr-1 hover:bg-surface-hover">
                          <button
                            type="button"
                            data-problem-row
                            className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-md py-1 pl-2 text-left outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                            title={`${p.message}${where(p) ? `\n${where(p)}` : ''}\n${r.command} · ${r.tab}\n${p.file ? 'Clique para abrir no VS Code' : 'Clique para ver na saída'}`}
                            onClick={() => openFile(r)}
                          >
                            <Icon
                              aria-label={p.severity === 'error' ? 'Erro' : 'Aviso'}
                              size={13}
                              className="mt-[3px] flex-none"
                              style={{
                                color:
                                  p.severity === 'error'
                                    ? 'var(--tone-red, var(--accent))'
                                    : 'var(--tone-yellow, var(--accent))',
                              }}
                            />
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className="line-clamp-2 text-[12.5px] break-words">{p.message}</span>
                              <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted">
                                {p.code && <span className="flex-none font-mono">{p.code}</span>}
                                {p.line && (
                                  <span className="flex-none tabular-nums">
                                    [{p.line}
                                    {p.column ? `, ${p.column}` : ''}]
                                  </span>
                                )}
                                <span className="min-w-0 truncate">{r.tab}</span>
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            className={`${ICON_BUTTON} opacity-0 group-focus-within:opacity-100 group-hover:opacity-100`}
                            aria-label="Ver na saída do terminal"
                            title="Ver na saída do terminal"
                            onClick={() => reveal(r)}
                          >
                            <ScrollText aria-hidden size={13} />
                          </button>
                          <button
                            type="button"
                            className={`${ICON_BUTTON} opacity-0 group-focus-within:opacity-100 group-hover:opacity-100`}
                            aria-label="Corrigir com o Claude Code"
                            title="Corrigir com o Claude Code"
                            onClick={() => fix([r])}
                          >
                            <Sparkles aria-hidden size={13} />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))
            )}
          </div>
        </Scroller>
      </PopoverContent>
    </Popover>
  )
}
