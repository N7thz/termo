/**
 * Histórico do repositório no painel de revisão: os commits em páginas, com o grafo das branches; os
 * arquivos e o diff de um commit; e os stashes (ver, aplicar e apagar).
 */
import { Button } from '@ui-sdk/react/button'
import { ArrowLeft, ChevronRight, Copy, LoaderCircle, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { copyText } from '../../lib/clipboard'
import { ipc } from '../../lib/ipc'
import { Scroller } from '../../lib/Scroller'
import { SkeletonRows } from '../../lib/Skeleton'
import { DiffView } from './DiffView'
import { type FileDiff, STATUS_LABEL, STATUS_LETTER, splitPath } from './diff'
import {
  type Commit,
  type CommitDetail,
  type CommitFile,
  type GraphRow,
  layoutGraph,
  refBadges,
  relativeDate,
  type Stash,
} from './history'
import { iconButton, textButton } from './styles'

const PAGE = 100
const ROW = 40
const LANE = 12
/** Colunas desenhadas; históricos com mais branches paralelas que isso ficam na última. */
const MAX_LANES = 8
const COLORS = ['blue', 'green', 'magenta', 'yellow', 'cyan', 'red'].map((c) => `var(--tone-${c}, var(--accent))`)

/** O que está aberto no detalhe: um commit ou um stash. */
interface Selected {
  hash: string
  title: string
  author: string | null
  date: number
}

interface Props {
  cwd: string | null
  /** Muda quando é para ler de novo (o git da aba mudou ou clicaram em Atualizar). */
  version: string
  /** Painel aberto nesta vista; fora dela, não lê nada. */
  active: boolean
  /** Todas as branches e tags, não só o histórico do HEAD. */
  all: boolean
  wrap: boolean
  fontFamily: string
  /** O stash aplicado mexe nos arquivos: a vista de alterações precisa reler. */
  onWorktreeChange: () => void
}

interface Log {
  commits: Commit[]
  hasMore: boolean
  stashes: Stash[]
}

export function HistoryView({ cwd, version, active, all, wrap, fontFamily, onWorktreeChange }: Props) {
  const [log, setLog] = useState<Log | null>(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [selected, setSelected] = useState<Selected | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** Respostas de uma pasta ou filtro anterior são descartadas. */
  const turn = useRef(0)
  const loaded = useRef(0)
  loaded.current = log?.commits.length ?? 0

  const load = useCallback(async () => {
    if (!cwd) return
    const mine = ++turn.current
    try {
      const [page, stashes] = await Promise.all([
        ipc.gitLog(cwd, 0, Math.min(Math.max(loaded.current, PAGE), 200), all),
        ipc.gitStashes(cwd),
      ])
      if (mine !== turn.current) return
      setMissing(page == null)
      setLog(page ? { commits: page.commits, hasMore: page.hasMore, stashes } : null)
      setError(null)
    } catch (err) {
      if (mine === turn.current) setError(String(err))
    }
  }, [cwd, all])

  // Outra pasta ou outro filtro: começa do zero.
  // biome-ignore lint/correctness/useExhaustiveDependencies: só a troca de pasta ou filtro limpa
  useEffect(() => {
    loaded.current = 0
    setLog(null)
    setMissing(false)
    setSelected(null)
    setNotice(null)
    setError(null)
  }, [cwd, all])

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` só dispara a recarga
  useEffect(() => {
    if (active) void load()
  }, [active, load, version])

  const more = async () => {
    if (!cwd || !log || loadingMore) return
    const mine = turn.current
    setLoadingMore(true)
    try {
      const page = await ipc.gitLog(cwd, log.commits.length, PAGE, all)
      if (mine !== turn.current || !page) return
      // Um commit novo desloca as páginas: sem repetir o que já está na lista.
      const seen = new Set(log.commits.map((c) => c.hash))
      setLog({
        ...log,
        commits: [...log.commits, ...page.commits.filter((c) => !seen.has(c.hash))],
        hasMore: page.hasMore,
      })
      setError(null)
    } catch (err) {
      setError(String(err))
    } finally {
      setLoadingMore(false)
    }
  }

  const rows = log ? layoutGraph(log.commits) : []
  const lanes = Math.min(
    MAX_LANES,
    rows.reduce((w, r) => Math.max(w, r.width), 1),
  )

  return (
    <>
      {selected && cwd && (
        <Detail cwd={cwd} item={selected} wrap={wrap} fontFamily={fontFamily} onBack={() => setSelected(null)} />
      )}
      {/* A lista continua montada atrás do detalhe, para voltar no mesmo ponto da rolagem. */}
      <div className={selected ? 'hidden' : 'flex min-h-0 flex-1 flex-col'}>
        <Scroller className="min-h-0 flex-1">
          <div>
            {error && (
              <div
                className="m-2.5 rounded-lg border border-border bg-surface p-2.5 text-[12px] text-muted"
                role="alert"
              >
                <p className="m-0 whitespace-pre-wrap">{error}</p>
                <Button className={`${textButton} mt-1.5 -ml-2`} onClick={() => void load()}>
                  Tentar de novo
                </Button>
              </div>
            )}
            {notice && (
              <p
                className="m-2.5 rounded-lg border border-border bg-surface p-2.5 text-[12px] text-muted"
                role="status"
              >
                {notice}
              </p>
            )}
            {!cwd && <Empty text="Abra uma aba para ver o histórico da pasta dela." />}
            {cwd && !log && !missing && !error && (
              <SkeletonRows rows={8} sub label="Lendo o histórico" rowClassName="h-10 px-3" />
            )}
            {missing && <Empty text="Esta pasta não é um repositório git." />}
            {cwd && log && log.stashes.length > 0 && (
              <Stashes
                cwd={cwd}
                stashes={log.stashes}
                onOpen={(s) => setSelected({ hash: s.hash, title: s.message, author: null, date: s.date })}
                onDone={(message) => {
                  setNotice(message)
                  void load()
                  onWorktreeChange()
                }}
              />
            )}
            {log && log.commits.length === 0 && <Empty text="Ainda não há commits neste repositório." />}
            {log && (
              <ul className="m-0 list-none p-0" aria-label="Commits">
                {log.commits.map((c, i) => (
                  <li key={c.hash}>
                    <CommitRow
                      commit={c}
                      row={rows[i]}
                      lanes={lanes}
                      onOpen={() => setSelected({ hash: c.hash, title: c.subject, author: c.author, date: c.date })}
                    />
                  </li>
                ))}
              </ul>
            )}
            {log?.hasMore && (
              <div className="flex justify-center py-2">
                <Button className={`${textButton} relative`} disabled={loadingMore} onClick={() => void more()}>
                  <span className={loadingMore ? 'invisible' : ''}>Carregar mais</span>
                  {loadingMore && (
                    <LoaderCircle aria-hidden size={13} className="absolute left-1/2 -ml-1.5 animate-spin" />
                  )}
                </Button>
              </div>
            )}
          </div>
        </Scroller>
      </div>
    </>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="m-0 px-4 py-8 text-center text-[12.5px] text-muted">{text}</p>
}

const x = (lane: number) => Math.min(lane, MAX_LANES - 1) * LANE + LANE / 2

function Graph({ row, lanes, merge }: { row: GraphRow; lanes: number; merge: boolean }) {
  const mid = ROW / 2
  return (
    <svg aria-hidden width={lanes * LANE} height={ROW} className="flex-none">
      {row.edges.map((e) => {
        const [y1, y2] = e.half === 'top' ? [0, mid] : [mid, ROW]
        const [a, b] = [x(e.from), x(e.to)]
        const bend = (y1 + y2) / 2
        return (
          <path
            key={`${e.half}-${e.from}-${e.to}`}
            d={a === b ? `M${a} ${y1}V${y2}` : `M${a} ${y1}C${a} ${bend} ${b} ${bend} ${b} ${y2}`}
            fill="none"
            strokeWidth={1.5}
            style={{ stroke: COLORS[e.color % COLORS.length] }}
          />
        )
      })}
      {/* Merge: bolinha vazada. */}
      <circle
        cx={x(row.lane)}
        cy={mid}
        r={3.5}
        strokeWidth={1.5}
        style={{
          stroke: COLORS[row.color % COLORS.length],
          fill: merge ? 'var(--bg)' : COLORS[row.color % COLORS.length],
        }}
      />
    </svg>
  )
}

const BADGE = {
  head: 'border-accent bg-accent/15 text-text',
  branch: 'border-accent/50 text-text',
  remote: 'border-border text-muted',
  tag: 'border-border bg-surface text-muted',
}

function CommitRow({
  commit,
  row,
  lanes,
  onOpen,
}: {
  commit: Commit
  row: GraphRow
  lanes: number
  onOpen: () => void
}) {
  const badges = refBadges(commit.refs)
  return (
    <button
      type="button"
      className="flex h-10 w-full items-center gap-1.5 pr-3 pl-2 text-left outline-none hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      onClick={onOpen}
      title={`${commit.subject}\n${commit.author} · ${new Date(commit.date * 1000).toLocaleString('pt-BR')}\n${commit.hash.slice(0, 10)}`}
    >
      <Graph row={row} lanes={lanes} merge={commit.parents.length > 1} />
      <span className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="flex min-w-0 items-center gap-1.5">
          {badges.slice(0, 3).map((b) => (
            <span
              key={`${b.kind}-${b.name}`}
              className={`max-w-36 flex-none truncate rounded-[5px] border px-1 text-[10.5px] leading-4 ${BADGE[b.kind]}`}
            >
              {b.name}
            </span>
          ))}
          {badges.length > 3 && <span className="flex-none text-[10.5px] text-muted">+{badges.length - 3}</span>}
          <span className="truncate text-[12.5px]">{commit.subject}</span>
        </span>
        <span className="truncate text-[11px] text-muted">
          {commit.author} · {relativeDate(commit.date)}
        </span>
      </span>
    </button>
  )
}

function Stashes({
  cwd,
  stashes,
  onOpen,
  onDone,
}: {
  cwd: string
  stashes: Stash[]
  onOpen: (stash: Stash) => void
  onDone: (message: string) => void
}) {
  const [expanded, setExpanded] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)

  const act = async (s: Stash, run: () => Promise<void>, done: string) => {
    if (busy) return
    setBusy(s.hash)
    setConfirm(null)
    try {
      await run()
      onDone(done)
    } catch (err) {
      // Recusado ou com conflito: a lista é lida de novo e o motivo fica à vista.
      onDone(String(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-label="Stashes" className="border-b border-hairline py-1">
      <button
        type="button"
        className="flex h-7 w-full items-center gap-1 px-2 text-left text-[11px] font-semibold tracking-[0.06em] text-muted uppercase outline-none hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <ChevronRight aria-hidden size={13} className={expanded ? 'rotate-90' : ''} />
        Stashes ({stashes.length})
      </button>
      {expanded && (
        <ul className="m-0 list-none p-0">
          {stashes.map((s) => (
            <li key={s.hash} className="relative flex h-9 items-center gap-1 pr-1.5 pl-3">
              <button
                type="button"
                className="flex h-full min-w-0 flex-1 flex-col justify-center rounded-md text-left outline-none hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
                onClick={() => onOpen(s)}
                title={s.message}
              >
                <span className="max-w-full truncate px-1 text-[12.5px]">{s.message}</span>
                <span className="px-1 text-[11px] text-muted">
                  stash@{'{'}
                  {s.index}
                  {'}'} · {relativeDate(s.date)}
                </span>
              </button>
              <Button
                className={textButton}
                disabled={busy != null}
                title="Aplica as alterações na pasta e mantém o stash guardado"
                onClick={() =>
                  void act(s, () => ipc.gitStashApply(cwd, s.index, s.hash), 'Stash aplicado. Ele continua guardado.')
                }
              >
                {busy === s.hash ? <LoaderCircle aria-hidden size={13} className="animate-spin" /> : null}
                Aplicar
              </Button>
              <Button
                className={iconButton}
                aria-label="Apagar o stash"
                title="Apagar o stash"
                disabled={busy != null}
                onClick={() => setConfirm(s.hash)}
              >
                <Trash2 aria-hidden size={13} />
              </Button>
              {confirm === s.hash && (
                <div
                  role="alertdialog"
                  aria-label="Apagar o stash?"
                  className="absolute inset-y-1 right-1.5 flex items-center gap-1 rounded-md bg-surface pl-2 shadow-card"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      e.stopPropagation()
                      setConfirm(null)
                    }
                  }}
                >
                  <span className="text-[12px] text-muted">Apagar para sempre?</span>
                  <Button
                    className={`${textButton} text-(--diff-del) hover:text-(--diff-del)`}
                    autoFocus
                    onClick={() => void act(s, () => ipc.gitStashDrop(cwd, s.index, s.hash), 'Stash apagado.')}
                  >
                    Apagar
                  </Button>
                  <Button className={textButton} onClick={() => setConfirm(null)}>
                    Cancelar
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Mensagem e arquivos de um commit ou stash, cada arquivo com o diff dele. */
function Detail({
  cwd,
  item,
  wrap,
  fontFamily,
  onBack,
}: {
  cwd: string
  item: Selected
  wrap: boolean
  fontFamily: string
  onBack: () => void
}) {
  const [detail, setDetail] = useState<CommitDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const back = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    back.current?.focus()
    let alive = true
    setDetail(null)
    ipc
      .gitCommitDetail(cwd, item.hash)
      .then((d) => alive && setDetail(d))
      .catch((err) => alive && setError(String(err)))
    return () => {
      alive = false
    }
  }, [cwd, item.hash])

  const body = detail?.message.split('\n').slice(1).join('\n').trim()
  const files = detail?.files ?? []

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: só trata o Esc que sobe dos botões do detalhe
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          onBack()
        }
      }}
    >
      <div className="flex flex-none items-center gap-1 border-b border-hairline px-1.5 py-1">
        <Button ref={back} className={textButton} onClick={onBack}>
          <ArrowLeft aria-hidden size={13} /> Voltar
        </Button>
        <span className="min-w-0 flex-1 truncate px-1 text-[11.5px] text-muted">
          {item.author ? `${item.author} · ` : 'Stash · '}
          {new Date(item.date * 1000).toLocaleString('pt-BR')}
        </span>
        <Button
          className={`${textButton} font-mono`}
          title="Copiar o hash"
          onClick={() => {
            void copyText(item.hash).then((ok) => ok && setCopied(true))
          }}
        >
          <Copy aria-hidden size={12} /> {copied ? 'copiado' : item.hash.slice(0, 7)}
        </Button>
      </div>
      <Scroller className="min-h-0 flex-1">
        <div>
          <div className="border-b border-hairline px-3 py-2">
            <h3 className="m-0 text-[13px] font-semibold [overflow-wrap:anywhere]">{item.title}</h3>
            {body && <p className="m-0 mt-1 text-[12px] whitespace-pre-wrap text-muted">{body}</p>}
          </div>
          {error && (
            <p className="m-2.5 text-[12px] text-muted" role="alert">
              {error}
            </p>
          )}
          {!detail && !error && <SkeletonRows rows={5} icon label="Lendo o commit" rowClassName="h-8 px-3" />}
          {detail && files.length === 0 && <Empty text="Nenhum arquivo mudou neste commit." />}
          {files.map((f) => (
            <FileDiffSection
              key={f.path}
              cwd={cwd}
              hash={item.hash}
              file={f}
              initiallyOpen={files.length <= 8}
              wrap={wrap}
              fontFamily={fontFamily}
            />
          ))}
          {detail && detail.omitted > 0 && <Empty text={`Mais ${detail.omitted} arquivos não listados.`} />}
        </div>
      </Scroller>
    </div>
  )
}

function FileDiffSection({
  cwd,
  hash,
  file,
  initiallyOpen,
  wrap,
  fontFamily,
}: {
  cwd: string
  hash: string
  file: CommitFile
  initiallyOpen: boolean
  wrap: boolean
  fontFamily: string
}) {
  const [open, setOpen] = useState(initiallyOpen)
  const [diff, setDiff] = useState<FileDiff | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { dir, name } = splitPath(file.path)

  useEffect(() => {
    if (!open || diff) return
    let alive = true
    ipc
      .gitCommitDiff(cwd, hash, file.path)
      .then((d) => alive && setDiff(d))
      .catch((err) => alive && setError(String(err)))
    return () => {
      alive = false
    }
  }, [open, diff, cwd, hash, file.path])

  const color = file.status === 'deleted' ? 'var(--diff-del)' : file.status === 'added' ? 'var(--diff-add)' : undefined
  return (
    <section className="border-b border-hairline" aria-label={file.path}>
      <button
        type="button"
        className="sticky top-0 z-1 flex h-8 w-full items-center gap-1.5 bg-bg/95 px-2 text-left text-[12.5px] outline-none backdrop-blur-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronRight aria-hidden size={13} className={`flex-none text-muted ${open ? 'rotate-90' : ''}`} />
        <span
          className="w-3 flex-none text-center font-mono text-[11px] font-semibold"
          title={STATUS_LABEL[file.status]}
          style={{ color: color ?? 'var(--tone-yellow, var(--accent))' }}
        >
          {STATUS_LETTER[file.status]}
        </span>
        <span className="min-w-0 flex-1 truncate" title={file.path}>
          <span className="text-muted">{dir}</span>
          {name}
        </span>
        <span className="flex-none pl-2 font-mono text-[11px] tabular-nums">
          {file.binary ? (
            <span className="text-muted">binário</span>
          ) : (
            <>
              <span style={{ color: 'var(--diff-add)' }}>+{file.added}</span>{' '}
              <span style={{ color: 'var(--diff-del)' }}>−{file.removed}</span>
            </>
          )}
        </span>
      </button>
      {open && (
        <DiffView
          path={file.path}
          diff={diff}
          error={error}
          whole={file.status === 'added'}
          wrap={wrap}
          fontFamily={fontFamily}
        />
      )}
    </section>
  )
}
