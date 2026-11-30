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
 * Linha do servidor no cartão da aba, no formato da linha do Claude: ponto · estado · porta · tempo no ar
 * (ou a contagem de erros).
 */
export function ServerCardLine({ info }: { info: ServerInfo }) {
  const now = useNow(info.status === 'starting')
  const failed = statusTone(info.status) === 'err'
  const [first, ...others] = info.urls
  const port = first ? `${portLabel(first)}${others.length ? ` +${others.length}` : ''}` : null
  const showPort = port && (info.status === 'up' || info.status === 'error' || info.status === 'stopping')
  const detail =
    info.status === 'error' && info.errors > 0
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
      <span className={`min-w-0 truncate ${failed ? 'font-medium text-text' : ''}`}>{statusLabel(info, now)}</span>
      {showPort && (
        <>
          <span aria-hidden className="flex-none opacity-50">
            ·
          </span>
          <span className="flex-none tabular-nums">{port}</span>
        </>
      )}
      {detail && (
        <>
          <span aria-hidden className="flex-none opacity-50">
            ·
          </span>
          <span className={`flex-none tabular-nums ${info.status === 'error' ? 'text-(--tone-red)' : ''}`}>
            {detail}
          </span>
        </>
      )}
    </span>
  )
}
