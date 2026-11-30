import { useEffect, useState } from 'react'
import { ServerDot } from './ServerBar'
import { portLabel, type ServerInfo, statusLabel, statusTone, uptimeLabel } from './server'

/** "No ar" e "Subindo há …" mudam com o tempo: relê a cada 15 s (a cada 1 s enquanto sobe). */
function useNow(fast: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), fast ? 1000 : 15_000)
    return () => window.clearInterval(t)
  }, [fast])
  return now
}

/**
 * Pedaço clicável da linha: fica acima do botão que cobre o cartão (o resto da linha ainda ativa a aba).
 * Fora da ordem do Tab, como o X do cartão: pelo teclado, as mesmas ações estão na barra e no painel de servidores.
 */
const link =
  'pointer-events-auto relative cursor-pointer rounded-[3px] tabular-nums underline-offset-2 hover:text-text hover:underline focus-visible:outline-2 focus-visible:outline-accent'

interface Props {
  info: ServerInfo
  /** Abre o endereço: no painel ao lado ou, com `invert` (Ctrl+clique), no navegador. */
  onOpen?: (url: string, invert: boolean) => void
  /** Leva à linha do primeiro erro, na aba. */
  onJumpError?: () => void
}

/**
 * Linha do servidor no cartão da aba, no formato da linha do Claude: ponto · estado · porta · tempo no ar
 * (ou a contagem de erros). A porta abre o endereço e os erros levam à linha.
 */
export function ServerCardLine({ info, onOpen, onJumpError }: Props) {
  const now = useNow(info.status === 'starting')
  const failed = statusTone(info.status) === 'err'
  const [first, ...others] = info.urls
  const port = first ? `${portLabel(first)}${others.length ? ` +${others.length}` : ''}` : null
  const showPort = port && (info.status === 'up' || info.status === 'error' || info.status === 'stopping')
  const errors = info.status === 'error' && info.errors > 0
  const detail = errors
    ? `${info.errors} ${info.errors === 1 ? 'erro' : 'erros'}`
    : info.status === 'up' && info.upSince != null
      ? uptimeLabel(now - info.upSince)
      : null
  return (
    <span
      className="pointer-events-none flex min-w-0 items-center gap-1.5 pl-6.5 text-[11.5px] whitespace-nowrap"
      title={`${info.command}${first ? `\n${info.urls.join('\n')}` : ''}`}
    >
      <ServerDot info={info} />
      <span className={`min-w-[2.5em] truncate ${failed ? 'font-medium text-text' : ''}`}>
        {statusLabel(info, now)}
      </span>
      {showPort && first && (
        <>
          <span aria-hidden className="flex-none opacity-50">
            ·
          </span>
          {onOpen ? (
            <button
              type="button"
              data-no-drag
              tabIndex={-1}
              className={`${link} flex-none`}
              title={`${info.urls.join('\n')}\nClique: abre ao lado · Ctrl+clique: no navegador`}
              aria-label={`Abrir ${first}`}
              onClick={(e) => {
                e.stopPropagation()
                onOpen(first, e.ctrlKey || e.metaKey)
              }}
            >
              {port}
            </button>
          ) : (
            <span className="flex-none tabular-nums">{port}</span>
          )}
        </>
      )}
      {detail && (
        <>
          <span aria-hidden className="flex-none opacity-50">
            ·
          </span>
          {errors && onJumpError ? (
            <button
              type="button"
              data-no-drag
              tabIndex={-1}
              className={`${link} min-w-0 shrink-[3] truncate text-(--tone-red)`}
              title="Ir para o primeiro erro"
              onClick={(e) => {
                e.stopPropagation()
                onJumpError()
              }}
            >
              {detail}
            </button>
          ) : (
            <span className={`min-w-0 shrink-[3] truncate tabular-nums ${errors ? 'text-(--tone-red)' : ''}`}>
              {detail}
            </span>
          )}
        </>
      )}
    </span>
  )
}
