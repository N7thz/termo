import { Button } from '@ui-sdk/react/button'
import { CircleAlert, Copy, FileCode, Globe, Sparkles, TriangleAlert, X } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { ipc } from '../../lib/ipc'
import { Scroller } from '../../lib/Scroller'
import { parseAnswer } from '../ai/answer'
import { openLink } from '../browser/links'
import { openViewer } from '../viewer/store'
import { errorInfo, errorSearchUrl, type Severity } from './matchers'

export interface ErrorPanelState {
  /** O erro com o stack trace logo abaixo (`errorBlock`). */
  text: string
  severity: Severity
  /** Pasta da aba, para os caminhos relativos. */
  cwd: string | null
  /** Explicação do Claude: só depois de pedida. */
  explain?: { status: 'loading' | 'done' | 'error'; text: string }
}

interface Props {
  state: ErrorPanelState
  fontFamily: string
  onClose: () => void
  onCopy: (text: string) => void
  onExplain: () => void
}

const action =
  'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50'
const sectionLabel = 'mb-1 text-[11px] font-semibold tracking-[0.04em] text-muted uppercase'

/**
 * Painel na lateral do terminal com o que importa de uma linha de erro/aviso: a mensagem, o código (com uma dica
 * para os mais comuns), os arquivos do stack trace (clique abre no visualizador, Ctrl+clique no VS Code) e, se
 * pedida, a explicação do Claude.
 */
export function ErrorPanel({ state, fontFamily, onClose, onCopy, onExplain }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const info = useMemo(() => errorInfo(state.text), [state.text])
  const isError = state.severity === 'error'
  const tone = isError ? 'var(--tone-red, var(--accent))' : 'var(--tone-yellow, var(--accent))'
  const Icon = isError ? CircleAlert : TriangleAlert
  const own = info.frames.filter((f) => !f.library)
  const library = info.frames.filter((f) => f.library)

  useEffect(() => {
    boxRef.current?.focus()
  }, [])

  const openFrame = (f: (typeof info.frames)[number], e: React.MouseEvent) => {
    const path = f.file.path ?? f.file.text
    if (e.ctrlKey || e.metaKey) void ipc.openInEditor(path, f.file.line, f.file.column, state.cwd).catch(() => {})
    else openViewer({ path, line: f.file.line, column: f.file.column, cwd: state.cwd })
  }

  const frameButton = (f: (typeof info.frames)[number]) => (
    <li key={f.file.text}>
      <button
        type="button"
        className={`flex w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[12px] hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent ${f.library ? 'text-muted' : 'text-text'}`}
        style={{ fontFamily }}
        title={`${f.file.text}\nClique: abrir no Termo · Ctrl+clique: VS Code`}
        onClick={(e) => openFrame(f, e)}
      >
        <FileCode aria-hidden size={13} className="flex-none text-muted" />
        <span className="truncate">{f.file.text}</span>
      </button>
    </li>
  )

  return (
    <div
      ref={boxRef}
      tabIndex={-1}
      role="dialog"
      aria-label={isError ? 'Informações do erro' : 'Informações do aviso'}
      className="absolute top-2 right-3 bottom-2 z-20 flex w-[min(420px,55%)] animate-pop-in flex-col overflow-hidden rounded-[10px] border border-hairline bg-material-thick text-text shadow-pop outline-none backdrop-blur-[28px] motion-reduce:animate-none reduced-transparency:bg-surface reduced-transparency:backdrop-blur-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <header className="flex items-center gap-2 border-b border-hairline px-3 py-2">
        <Icon aria-hidden size={14} className="flex-none" style={{ color: tone }} />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{isError ? 'Erro' : 'Aviso'}</span>
        {info.code && (
          <code
            className="flex-none rounded-md border border-hairline px-1.5 py-0.5 text-[11.5px]"
            style={{ fontFamily, color: tone }}
          >
            {info.code}
          </code>
        )}
        <Button className={`${action} px-1.5`} aria-label="Fechar" onClick={onClose}>
          <X aria-hidden size={14} />
        </Button>
      </header>

      <Scroller className="min-h-0 flex-1">
        <div className="flex flex-col gap-3.5 px-3 py-3 text-[12.5px]/[1.55]">
          <p className="m-0 break-words whitespace-pre-wrap" style={{ fontFamily }}>
            {info.message}
          </p>

          {info.hint && (
            <section>
              <h3 className={sectionLabel}>O que costuma ser</h3>
              <p className="m-0">{info.hint}</p>
            </section>
          )}

          {own.length > 0 && (
            <section>
              <h3 className={sectionLabel}>No seu código</h3>
              <ul className="m-0 flex list-none flex-col p-0">{own.map(frameButton)}</ul>
            </section>
          )}
          {library.length > 0 && (
            <section>
              <h3 className={sectionLabel}>Em dependências e no runtime</h3>
              <ul className="m-0 flex list-none flex-col p-0">{library.map(frameButton)}</ul>
            </section>
          )}

          {state.explain && (
            <section aria-live="polite">
              <h3 className={sectionLabel}>Explicação do Claude</h3>
              {state.explain.status === 'loading' && (
                <span className="inline-flex items-center gap-2 text-muted">
                  <span className="size-2 animate-ping rounded-full bg-claude motion-reduce:animate-none" aria-hidden />
                  Perguntando ao Claude…
                </span>
              )}
              {state.explain.status === 'error' && <p className="m-0 text-muted">{state.explain.text}</p>}
              {state.explain.status === 'done' &&
                parseAnswer(state.explain.text).map((part, i) =>
                  part.type === 'text' ? (
                    // biome-ignore lint/suspicious/noArrayIndexKey: a resposta não muda depois de pronta
                    <p key={i} className="m-0 mb-2 whitespace-pre-wrap">
                      {part.text}
                    </p>
                  ) : (
                    <pre
                      // biome-ignore lint/suspicious/noArrayIndexKey: a resposta não muda depois de pronta
                      key={i}
                      className="m-0 mb-2 overflow-x-auto rounded-md bg-bg px-2.5 py-2 text-[12px]"
                      style={{ fontFamily }}
                    >
                      {part.code}
                    </pre>
                  ),
                )}
            </section>
          )}

          {state.text.includes('\n') && (
            <details>
              <summary className="cursor-pointer text-[12px] text-muted hover:text-text">Texto completo</summary>
              <pre
                className="m-0 mt-1.5 overflow-x-auto rounded-md bg-bg px-2.5 py-2 text-[11.5px]"
                style={{ fontFamily }}
              >
                {state.text}
              </pre>
            </details>
          )}
        </div>
      </Scroller>

      <footer className="flex flex-wrap items-center gap-1 border-t border-hairline px-2 py-1.5">
        <Button
          className={`${action} mr-auto`}
          disabled={state.explain?.status === 'loading'}
          onClick={onExplain}
          title="Pergunta ao Claude o que causou e como corrigir"
        >
          <Sparkles aria-hidden size={13} className="text-claude" />
          {state.explain ? 'Explicar de novo' : 'Explicar com o Claude'}
        </Button>
        <Button className={action} onClick={() => onCopy(state.text)}>
          <Copy aria-hidden size={13} /> Copiar
        </Button>
        <Button
          className={action}
          title="Pesquisa a mensagem na web (sem os caminhos de arquivo)"
          onClick={(e) => openLink(errorSearchUrl(info.message), e.ctrlKey || e.metaKey)}
        >
          <Globe aria-hidden size={13} /> Pesquisar
        </Button>
      </footer>
    </div>
  )
}
