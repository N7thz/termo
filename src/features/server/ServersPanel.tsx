import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover'
import { CircleX, ExternalLink, RotateCcw, Square, Zap } from 'lucide-react'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { Scroller } from '../../lib/Scroller'
import { openLink } from '../browser/links'
import { ServerDot } from './ServerBar'
import {
  displayUrl,
  orderServers,
  type ServerAction,
  serversSummary,
  statusLabel,
  statusTone,
  type TabServer,
  uptimeLabel,
} from './server'

interface Props {
  servers: readonly TabServer[]
  /** Classe do botão (o mesmo item da barra inferior). */
  className: string
  onOpenTab: (key: number) => void
  onAction: (key: number, action: ServerAction) => void
}

// O mesmo painel suspenso do sino (InboxPanel): material grosso, cantos de 12px, mola ao abrir.
const PANEL =
  'm-0 flex max-h-[min(460px,70vh)] w-[min(400px,calc(100vw-24px))] origin-(--transform-origin) flex-col overflow-hidden rounded-[12px] border border-hairline bg-material-thick p-0 text-text shadow-pop backdrop-blur-[28px] backdrop-saturate-180 outline-none [transition:opacity_120ms_ease-out,scale_160ms_var(--spring-soft)] data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-starting-style:scale-[0.97] data-starting-style:opacity-0 reduced-transparency:bg-surface reduced-transparency:backdrop-blur-none motion-reduce:scale-100'
const ICON_BUTTON =
  'inline-flex size-7 flex-none cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-disabled:pointer-events-none aria-disabled:opacity-40'

/** "há 4 min" muda com o tempo: relê a cada 15 s com o painel aberto (a cada 1 s se algum está subindo). */
function useNow(active: boolean, fast: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const t = window.setInterval(() => setNow(Date.now()), fast ? 1000 : 15_000)
    return () => window.clearInterval(t)
  }, [active, fast])
  return now
}

/**
 * Servidores de todas as abas: botão na barra inferior com o resumo ("2 no ar", "1 com erro · 2 no ar") e um
 * painel com uma linha por servidor (projeto, endereço, estado, aba) e Abrir, Reiniciar e Parar. Clicar na
 * linha leva à aba. Some quando nenhuma aba roda servidor.
 */
export function ServersPanel({ servers, className, onOpenTab, onAction }: Props) {
  const [open, setOpen] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)
  const shown = orderServers(servers)
  const summary = serversSummary(servers)
  const now = useNow(
    open,
    shown.some((s) => s.info.status === 'starting'),
  )

  // Fechar com o último servidor parado: o botão some e o painel não pode ficar solto.
  useEffect(() => {
    if (!summary && open) setOpen(false)
  }, [summary, open])

  if (!summary) return null

  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-server-row]') ?? [])
    if (!rows.length) return
    e.preventDefault()
    const i = rows.findIndex((r) => r.contains(document.activeElement))
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? rows.length - 1
          : e.key === 'ArrowDown'
            ? Math.min(rows.length - 1, i + 1)
            : Math.max(0, i - 1)
    rows[next].focus()
  }

  const row = ({ key, tab, info }: TabServer) => {
    const [first, ...others] = info.urls
    const tone = statusTone(info.status)
    const busy = info.status === 'restarting' || info.status === 'stopping'
    const settled = info.status === 'crashed' || (info.status === 'port-busy' && info.exitCode != null)
    const when =
      info.status === 'up' && info.upSince != null
        ? uptimeLabel(now - info.upSince)
        : info.status === 'error' && info.errors > 0
          ? `${info.errors} ${info.errors === 1 ? 'erro' : 'erros'}`
          : null
    const name = info.project ?? info.command
    return (
      <li key={key} className="group flex items-center gap-1 rounded-md pr-1 hover:bg-surface-hover">
        <button
          type="button"
          data-server-row
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-md py-1.5 pl-2 text-left outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
          title={`${info.command}${info.urls.length ? `\n${info.urls.join('\n')}` : ''}\nClique para ir à aba`}
          onClick={() => {
            setOpen(false)
            onOpenTab(key)
          }}
        >
          <ServerDot info={info} className="mt-[6px]" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex min-w-0 items-baseline gap-1.5 text-[12.5px]">
              <span className="min-w-0 truncate font-medium">{name}</span>
              {first && !settled && (
                <span className="flex-none text-muted tabular-nums">
                  {displayUrl(first).replace(/^localhost/, '')}
                  {others.length > 0 && <span className="opacity-70"> +{others.length}</span>}
                </span>
              )}
            </span>
            <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted">
              <span className={`flex-none ${tone === 'err' ? 'font-medium text-(--tone-red)' : ''}`}>
                {statusLabel(info, now)}
              </span>
              {when && (
                <>
                  <span aria-hidden className="opacity-50">
                    ·
                  </span>
                  <span className={`flex-none tabular-nums ${info.status === 'error' ? 'text-(--tone-red)' : ''}`}>
                    {when}
                  </span>
                </>
              )}
              <span aria-hidden className="opacity-50">
                ·
              </span>
              <span className="min-w-0 truncate">{tab}</span>
            </span>
          </span>
        </button>
        {/* Largura fixa dos três botões: trocar Parar por Forçar parada não empurra nada. */}
        {tone === 'err' && info.status !== 'port-busy' ? (
          <button
            type="button"
            className={`${ICON_BUTTON} text-(--tone-red) hover:text-(--tone-red)`}
            aria-label={`Ver o erro de ${name}`}
            title="Ver o erro"
            onClick={() => {
              setOpen(false)
              // Leva à aba e à linha do erro.
              onAction(key, 'error')
            }}
          >
            <CircleX aria-hidden size={14} />
          </button>
        ) : (
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={first ? `Abrir ${first}` : 'Sem endereço ainda'}
            aria-disabled={!first || settled || undefined}
            title={
              first ? `Abrir ${displayUrl(first)}\nClique: ao lado · Ctrl+clique: no navegador` : 'Sem endereço ainda'
            }
            onClick={(e) => {
              if (!first) return
              setOpen(false)
              openLink(first, e.ctrlKey || e.metaKey)
            }}
          >
            <ExternalLink aria-hidden size={14} />
          </button>
        )}
        <button
          type="button"
          className={ICON_BUTTON}
          aria-label={`${info.status === 'port-busy' ? 'Tentar de novo' : 'Reiniciar'} ${name}`}
          title={info.status === 'port-busy' ? 'Tentar de novo' : 'Reiniciar'}
          aria-disabled={busy || undefined}
          onClick={() => !busy && onAction(key, 'restart')}
        >
          <RotateCcw aria-hidden size={13} />
        </button>
        {info.stuck ? (
          <button
            type="button"
            className={`${ICON_BUTTON} text-(--tone-red) hover:text-(--tone-red)`}
            aria-label={`Forçar parada de ${name}`}
            title="O processo não saiu com Ctrl+C: encerra ele e os que ele abriu"
            onClick={() => onAction(key, 'force-stop')}
          >
            <Zap aria-hidden size={13} />
          </button>
        ) : (
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={`Parar ${name}`}
            title="Parar (Ctrl+C)"
            aria-disabled={settled || info.status === 'stopping' || undefined}
            onClick={() => !settled && info.status !== 'stopping' && onAction(key, 'stop')}
          >
            <Square aria-hidden size={11} fill="currentColor" />
          </button>
        )}
      </li>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger
        className={`${className} max-w-[22em] tabular-nums`}
        title={`${shown.length} ${shown.length === 1 ? 'servidor' : 'servidores'} nas abas · clique para ver`}
        aria-label={`Servidores: ${summary.text}`}
      >
        <ServerDot tone={summary.tone} />
        <span className={`truncate ${summary.tone === 'err' ? 'text-text' : ''}`}>{summary.text}</span>
      </PopoverTrigger>
      {/* role=dialog explícito: o painel do navegador (webview nativo, por cima do HTML) se esconde ao ver um. */}
      <PopoverContent
        role="dialog"
        className={PANEL}
        side="top"
        align="end"
        sideOffset={6}
        collisionPadding={8}
        initialFocus={() => listRef.current?.querySelector<HTMLElement>('[data-server-row]') ?? undefined}
      >
        <div className="flex items-baseline gap-2 border-b border-hairline px-3 py-2">
          <PopoverTitle className="m-0 flex-1 text-[13px] font-semibold">Servidores</PopoverTitle>
          <span className="text-[11.5px] text-muted">{summary.text}</span>
        </div>
        <Scroller className="min-h-0 flex-1">
          <ul ref={listRef} className="m-0 flex list-none flex-col gap-px p-1.5" onKeyDown={onListKey}>
            {shown.map(row)}
          </ul>
        </Scroller>
      </PopoverContent>
    </Popover>
  )
}
