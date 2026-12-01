/**
 * O diff de um arquivo, linha a linha, com as palavras alteradas em destaque. Usado pela revisão de código
 * (com comentários), pelo histórico e pelo `termo diff`. As cores vêm de `--diff-add` e `--diff-del`.
 */
import { Button } from '@ui-sdk/react/button'
import { MessageSquarePlus, Trash2 } from 'lucide-react'
import { Fragment, useState } from 'react'
import { SkeletonRows } from '../../lib/Skeleton'
import {
  type DiffLine,
  type FileDiff,
  type Hunk,
  lineKey,
  lineSegments,
  parseDiff,
  type ReviewComment,
  type Segment,
} from './diff'
import { textButton } from './styles'

/** Linhas desenhadas de uma vez em diffs enormes (o resto aparece em "mostrar tudo"). */
const RENDER_LINES = 2500

export interface DiffComments {
  list: ReviewComment[]
  onAdd: (comment: ReviewComment) => void
  onRemove: (id: string) => void
}

interface Props {
  /** Caminho do arquivo: vai nos comentários e nas chaves das linhas. */
  path: string
  /** `null` enquanto carrega. */
  diff: FileDiff | null
  error?: string | null
  /** Arquivo novo é todo verde: o fundo fica mais leve para a cor não perder o sentido. */
  whole?: boolean
  wrap: boolean
  fontFamily: string
  /** Sem isto, o diff é só leitura. */
  comments?: DiffComments
}

export function DiffView({ path, diff, error, whole = false, wrap, fontFamily, comments }: Props) {
  const [showAll, setShowAll] = useState(false)
  const hunks: Hunk[] = diff && !diff.binary ? parseDiff(diff.diff) : []
  let budget = showAll ? Number.POSITIVE_INFINITY : RENDER_LINES

  return (
    <div className={`pb-1.5 text-[12px]/[1.55] ${wrap ? '' : 'overflow-x-auto'}`} style={{ fontFamily }}>
      {error && <p className="m-0 px-3 py-2 font-sans text-muted">{error}</p>}
      {!diff && !error && <SkeletonRows rows={6} label="Carregando o diff" rowClassName="h-[1.55em] px-3" />}
      {diff?.binary && <p className="m-0 px-3 py-2 font-sans text-muted">Arquivo binário: sem diff de texto.</p>}
      {diff && !diff.binary && hunks.length === 0 && (
        <p className="m-0 px-3 py-2 font-sans text-muted">
          Sem diferença de conteúdo (só permissões ou arquivo vazio).
        </p>
      )}
      <table className={`w-full border-collapse ${wrap ? 'table-fixed' : ''}`}>
        {wrap && (
          <colgroup>
            <col style={{ width: '4.5ch' }} />
            <col style={{ width: '4.5ch' }} />
            <col style={{ width: '2ch' }} />
            <col />
          </colgroup>
        )}
        <tbody>
          {hunks.map((h, hi) => {
            if (budget <= 0) return null
            const lines = h.lines.slice(0, budget)
            budget -= lines.length
            const segments = lineSegments(lines)
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: os trechos não mudam de ordem
              <Fragment key={hi}>
                <tr data-hunk>
                  <td
                    colSpan={4}
                    className="truncate bg-surface/60 px-3 py-0.5 font-sans text-[11px] text-muted select-none"
                    title={h.header}
                  >
                    {whole ? 'Arquivo novo' : `Linha ${h.start}`}
                    {h.context && <span className="pl-2 font-mono text-text/70">{h.context}</span>}
                  </td>
                </tr>
                {lines.map((l, li) => (
                  <Line
                    key={lineKey(path, l)}
                    path={path}
                    line={l}
                    segments={segments[li]}
                    soft={whole}
                    wrap={wrap}
                    comments={comments}
                  />
                ))}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {(budget <= 0 || diff?.truncated) && (
        <div className="flex items-center gap-2 px-3 py-1.5 font-sans text-[12px] text-muted">
          {budget <= 0 && !showAll && (
            <Button className={textButton} onClick={() => setShowAll(true)}>
              Mostrar o diff inteiro
            </Button>
          )}
          {diff?.truncated && <span>O diff foi cortado em 1 MB.</span>}
        </div>
      )}
    </div>
  )
}

/** Uma linha do diff com os comentários dela e, quando aberto, o editor de um comentário novo. */
function Line({
  path,
  line,
  segments,
  soft,
  wrap,
  comments,
}: {
  path: string
  line: DiffLine
  segments?: Segment[]
  soft: boolean
  wrap: boolean
  comments?: DiffComments
}) {
  const [editing, setEditing] = useState(false)
  const key = lineKey(path, line)
  const here = comments?.list.filter((c) => `${c.path}:${c.side}:${c.line}` === key) ?? []
  return (
    <>
      <DiffRow
        line={line}
        segments={segments}
        soft={soft}
        wrap={wrap}
        onComment={comments ? () => setEditing(true) : undefined}
      />
      {here.map((c) => (
        <CommentRow key={c.id} comment={c} onRemove={() => comments?.onRemove(c.id)} />
      ))}
      {editing && (
        <CommentEditor
          onCancel={() => setEditing(false)}
          onSave={(text) => {
            setEditing(false)
            comments?.onAdd({
              id: `${key}:${Date.now()}`,
              path,
              line: (line.type === 'del' ? line.oldNo : line.newNo) ?? 0,
              side: line.type === 'del' ? 'old' : 'new',
              code: line.text,
              text,
            })
          }}
        />
      )}
    </>
  )
}

const tint = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`

function DiffRow({
  line,
  segments,
  soft,
  wrap,
  onComment,
}: {
  line: DiffLine
  segments?: Segment[]
  soft: boolean
  wrap: boolean
  onComment?: () => void
}) {
  const sign = line.type === 'add' ? '+' : line.type === 'del' ? '−' : ' '
  const color = line.type === 'add' ? 'var(--diff-add)' : line.type === 'del' ? 'var(--diff-del)' : undefined
  // Com realce de palavras, a linha fica mais clara e o que mudou ganha o tom forte.
  const background = color ? tint(color, soft ? 6 : segments ? 8 : 13) : undefined
  const gutter =
    'w-[1%] px-1.5 text-right align-top text-[11px] whitespace-nowrap text-muted/70 tabular-nums select-none'
  return (
    <tr className="group/line" style={{ background }}>
      <td className={gutter}>{line.oldNo ?? ''}</td>
      <td className={`${gutter} relative`}>
        {onComment && (
          <button
            type="button"
            className="absolute inset-y-0 left-0 grid w-full place-items-center text-accent opacity-0 group-hover/line:opacity-100 focus-visible:opacity-100"
            aria-label={`Comentar a linha ${line.newNo ?? line.oldNo}`}
            onClick={onComment}
          >
            <MessageSquarePlus aria-hidden size={12} />
          </button>
        )}
        <span className={onComment ? 'group-hover/line:opacity-0' : ''}>{line.newNo ?? ''}</span>
      </td>
      <td className="w-[1%] pr-1 align-top select-none" style={{ color }}>
        {sign}
      </td>
      <td className={`pr-3 align-top ${wrap ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre'}`}>
        {segments && color
          ? segments.map((s, i) =>
              s.changed ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: pedaços fixos de uma linha
                <span key={i} className="rounded-[3px]" style={{ background: tint(color, 34) }}>
                  {s.text}
                </span>
              ) : (
                // biome-ignore lint/suspicious/noArrayIndexKey: pedaços fixos de uma linha
                <Fragment key={i}>{s.text}</Fragment>
              ),
            )
          : line.text || ' '}
      </td>
    </tr>
  )
}

function CommentRow({ comment, onRemove }: { comment: ReviewComment; onRemove: () => void }) {
  return (
    <tr>
      <td colSpan={4} className="px-3 py-1 font-sans">
        <div className="flex items-start gap-2 rounded-lg border border-accent/40 bg-surface px-2.5 py-1.5 text-[12.5px]">
          <MessageSquarePlus aria-hidden size={13} className="mt-0.5 flex-none text-accent" />
          <p className="m-0 min-w-0 flex-1 whitespace-pre-wrap">{comment.text}</p>
          <button
            type="button"
            className="grid size-5 flex-none place-items-center rounded text-muted hover:text-text"
            aria-label="Apagar o comentário"
            onClick={onRemove}
          >
            <Trash2 aria-hidden size={12} />
          </button>
        </div>
      </td>
    </tr>
  )
}

function CommentEditor({ onSave, onCancel }: { onSave: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState('')
  const save = () => text.trim() && onSave(text)
  return (
    <tr>
      <td colSpan={4} className="px-3 py-1.5 font-sans">
        <div className="flex flex-col gap-1.5 rounded-lg border border-accent/50 bg-surface p-2">
          <textarea
            // biome-ignore lint/a11y/noAutofocus: o editor abre a pedido, no clique da linha
            autoFocus
            rows={2}
            value={text}
            placeholder="O que o Claude deve mudar aqui?"
            aria-label="Comentário"
            className="min-h-12 resize-y border-0 bg-transparent p-0 text-[12.5px] text-text outline-none placeholder:text-muted"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                save()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                onCancel()
              }
            }}
          />
          <div className="flex items-center justify-end gap-1">
            <span className="mr-auto text-[11px] text-muted">Ctrl+Enter salva · Esc cancela</span>
            <Button className={textButton} onClick={onCancel}>
              Cancelar
            </Button>
            <Button className={`${textButton} text-text`} disabled={!text.trim()} onClick={save}>
              Comentar
            </Button>
          </div>
        </div>
      </td>
    </tr>
  )
}
