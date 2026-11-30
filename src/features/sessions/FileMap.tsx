import { ChevronRight, FolderGit2, Shuffle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { type FileDiff, parseDiff, splitPath } from '../code-review/diff'
import type { MapFile, RepoMap, TabSummary } from './board'

const GREEN = 'var(--tone-green, var(--accent))'
const RED = 'var(--tone-red, var(--claude))'
const YELLOW = 'var(--tone-yellow, var(--accent))'
const sectionTitle = 'm-0 flex items-center gap-2 text-[12px] font-semibold tracking-[0.04em] text-muted uppercase'
const chip =
  'inline-flex h-6 flex-none items-center gap-1 rounded-md border border-border px-1.5 text-[11.5px] text-text tabular-nums hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent'
/** Linhas de diff mostradas no mapa; o resto fica para o code review. */
const DIFF_LINES = 400

const STATUS_LABEL: Record<MapFile['status'], string> = {
  modified: 'alterado',
  added: 'novo',
  deleted: 'apagado',
  untracked: 'novo, fora do git',
  conflict: 'conflito de merge',
}

function Diff({ root, path }: { root: string; path: string }) {
  const [diff, setDiff] = useState<FileDiff | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    ipc.reviewDiff(root, path).then(
      (d) => alive && setDiff(d),
      (e) => alive && setError(String(e)),
    )
    return () => {
      alive = false
    }
  }, [root, path])

  if (error) return <p className="m-0 px-3 py-2 text-[12px] text-muted">Não deu para ler o diff: {error}</p>
  if (!diff) return <div className="mx-3 my-2 h-16 animate-pulse rounded-md bg-surface motion-reduce:animate-none" />
  if (diff.binary) return <p className="m-0 px-3 py-2 text-[12px] text-muted">Arquivo binário: sem diff de texto.</p>
  const lines = parseDiff(diff.diff).flatMap((h) => [
    { type: 'hunk' as const, text: h.header },
    ...h.lines.map((l) => ({ type: l.type, text: l.text })),
  ])
  if (lines.length === 0) return <p className="m-0 px-3 py-2 text-[12px] text-muted">Sem mudanças de texto.</p>
  const shown = lines.slice(0, DIFF_LINES)
  return (
    <div className="max-h-[360px] overflow-auto border-t border-border bg-bg py-1 font-mono text-[11.5px] leading-[1.5]">
      {shown.map((l, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: linhas do diff, ordem fixa
          key={i}
          className="px-3 whitespace-pre"
          style={
            l.type === 'add'
              ? { color: GREEN, background: `color-mix(in srgb, ${GREEN} 10%, transparent)` }
              : l.type === 'del'
                ? { color: RED, background: `color-mix(in srgb, ${RED} 10%, transparent)` }
                : l.type === 'hunk'
                  ? { color: 'var(--muted)' }
                  : undefined
          }
        >
          {l.type === 'add' ? '+' : l.type === 'del' ? '−' : l.type === 'hunk' ? '' : ' '}
          {l.text}
        </div>
      ))}
      {(lines.length > DIFF_LINES || diff.truncated) && (
        <p className="m-0 px-3 py-1 font-sans text-[11.5px] text-muted">
          Diff cortado aqui. O arquivo inteiro fica no Code review.
        </p>
      )}
    </div>
  )
}

function FileRow({
  root,
  file,
  titles,
  open,
  onToggle,
  onGoTo,
}: {
  root: string
  file: MapFile
  titles: ReadonlyMap<number, string>
  open: boolean
  onToggle: () => void
  onGoTo: (key: number) => void
}) {
  const { dir, name } = splitPath(file.path)
  const shared = file.tabs.length > 1
  const orphan = file.tabs.length === 0
  return (
    <li className="flex flex-col">
      <div className="flex min-h-9 items-center gap-2 px-2">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1.5 text-left text-[12.5px] hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
          aria-expanded={open}
          title={`${file.path}\n${STATUS_LABEL[file.status]}\nClique para ${open ? 'esconder' : 'ver'} o diff`}
          onClick={onToggle}
        >
          <ChevronRight
            aria-hidden
            size={12}
            className={`flex-none text-muted [transition:rotate_160ms_ease-out] ${open ? 'rotate-90' : ''}`}
          />
          {shared && (
            <Shuffle aria-label="Mais de uma aba mexeu neste arquivo" role="img" size={12} style={{ color: YELLOW }} />
          )}
          <span className="min-w-0 truncate">
            <span className="text-muted">{dir}</span>
            <span className="text-text">{name}</span>
          </span>
          <span className="ml-auto flex-none text-[11px] tabular-nums">
            {file.status === 'untracked' || file.status === 'added' ? (
              <span className="text-muted">novo</span>
            ) : file.status === 'deleted' ? (
              <span className="text-muted">apagado</span>
            ) : (
              <>
                <span style={{ color: GREEN }}>+{file.added}</span> <span style={{ color: RED }}>−{file.removed}</span>
              </>
            )}
          </span>
        </button>
        <span className="flex flex-none items-center gap-1">
          {orphan ? (
            <span className="text-[11.5px] text-muted" title="Nenhuma sessão das abas abertas editou este arquivo">
              sem dono
            </span>
          ) : (
            file.tabs.map((n) => (
              <button
                key={n}
                type="button"
                className={chip}
                style={shared ? { borderColor: YELLOW } : undefined}
                title={`${titles.get(n) ?? `aba ${n}`}\nIr para a aba`}
                onClick={() => onGoTo(n)}
              >
                aba {n}
              </button>
            ))
          )}
        </span>
      </div>
      {open && <Diff root={root} path={file.path} />}
    </li>
  )
}

/** Mapa de arquivos: os arquivos sem commit de cada repositório das abas e as abas que mexeram em cada um. */
export function FileMap({
  repos,
  tabs,
  onGoTo,
}: {
  repos: readonly RepoMap[]
  tabs: readonly TabSummary[]
  onGoTo: (key: number) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const titles = new Map(tabs.map((t) => [t.num, t.title]))

  if (repos.length === 0) {
    return (
      <p className="m-0 text-[13px] text-muted">
        Nenhuma aba está numa pasta com git. O mapa mostra os arquivos sem commit dos repositórios das abas.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {repos.map((r) => {
        const conflicts = r.files.filter((f) => f.tabs.length > 1).length
        return (
          <section key={r.root} className="flex flex-col gap-2" aria-label={`Arquivos de ${r.name}`}>
            <h2 className={sectionTitle} title={r.root}>
              <FolderGit2 aria-hidden size={13} />
              {r.name}
              <span className="font-normal tracking-normal normal-case">
                {r.branch ? `· ${r.branch} ` : ''}·{' '}
                {r.files.length === 0 ? 'tudo commitado' : `${r.files.length} sem commit`}
                {conflicts > 0 && <span style={{ color: YELLOW }}> · {conflicts} em conflito</span>}
              </span>
            </h2>
            {r.files.length > 0 && (
              <ul className="m-0 flex list-none flex-col divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-surface p-0">
                {r.files.map((f) => {
                  const id = `${r.root}\n${f.path}`
                  return (
                    <FileRow
                      key={f.path}
                      root={r.root}
                      file={f}
                      titles={titles}
                      open={open === id}
                      onToggle={() => setOpen((cur) => (cur === id ? null : id))}
                      onGoTo={onGoTo}
                    />
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}
