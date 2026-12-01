import { CircleX, ExternalLink, RotateCcw, Square, TriangleAlert, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PortOwner } from '../ports/PortOwner'
import { chip } from '../terminal/ContextBar'
import { displayUrl, type ServerInfo, statusLabel, statusTone, uptimeLabel } from './server'

interface Props {
  info: ServerInfo
  fontFamily: string
  fontSize: number
  /** Abre o endereço: no painel ao lado ou, com `invert` (Ctrl+clique), no navegador. */
  onOpen: (url: string, invert: boolean) => void
  onRestart: () => void
  onStop: () => void
  /** Parando há alguns segundos sem sair: encerra o processo à força. */
  onForceStop: () => void
  onJump: (kind: 'error' | 'warning') => void
}

/** Ponto de estado: o mesmo da linha do cartão da aba. */
export function ServerDot({
  info,
  tone: fixed,
  className = '',
}: {
  info?: ServerInfo
  /** Tom sem servidor por trás (o resumo do painel de servidores). */
  tone?: ReturnType<typeof statusTone>
  className?: string
}) {
  const tone = fixed ?? statusTone(info?.status ?? 'starting')
  const pulse = info?.pulse ?? 0
  const color =
    tone === 'up'
      ? 'bg-(--tone-green)'
      : tone === 'err'
        ? 'bg-(--tone-red)'
        : tone === 'off'
          ? 'bg-transparent shadow-[inset_0_0_0_1.5px_var(--muted)]'
          : 'bg-muted animate-pulse'
  return (
    <span
      // A chave muda a cada recompilação: o ponto pisca duas vezes (sem animação com "reduzir movimento").
      key={tone === 'up' ? pulse : tone}
      aria-hidden
      className={`size-[7px] flex-none rounded-full ${color} ${
        tone === 'up' && pulse > 0 ? 'animate-[pulse_0.7s_ease-in-out_2]' : ''
      } motion-reduce:animate-none ${className}`}
    />
  )
}

/** Atualiza o "há 4 min" (e o "Subindo há 25 s", a cada segundo) só enquanto a barra existe. */
function useNow(fast: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), fast ? 1000 : 15_000)
    return () => window.clearInterval(t)
  }, [fast])
  return now
}

const button = `${chip} text-text justify-center`
const label = '@max-[430px]:hidden'

/**
 * Barra do servidor: entra no lugar da linha de contexto enquanto a aba roda um comando de servidor (e
 * fica depois de uma queda, até o próximo comando). Estado, endereço, tempo no ar, erros e avisos,
 * Reiniciar e Parar. Estreita (tela dividida), some o tempo e os botões ficam só com o ícone.
 */
export function ServerBar({ info, fontFamily, fontSize, onOpen, onRestart, onStop, onForceStop, onJump }: Props) {
  const starting = info.status === 'starting' || info.status === 'restarting' || info.status === 'stopping'
  const now = useNow(starting && Date.now() - info.startedAt < 10 * 60_000)
  const tone = statusTone(info.status)
  const failed = tone === 'err'
  const settled =
    info.status === 'crashed' || info.status === 'stopped' || (info.status === 'port-busy' && info.exitCode != null)
  const [first, ...others] = info.urls
  const text = statusLabel(info, now)
  const restartLabel =
    info.status === 'restarting'
      ? 'Reiniciando…'
      : info.status === 'port-busy'
        ? 'Tentar de novo'
        : info.status === 'stopped'
          ? 'Rodar de novo'
          : 'Reiniciar'

  return (
    <div
      role="toolbar"
      aria-label={`Servidor: ${text}`}
      className="@container flex min-w-0 flex-none items-center gap-1.5 overflow-hidden pt-2 select-none"
      style={{ fontFamily, fontSize: Math.round(fontSize * 0.86) }}
    >
      <span
        className="inline-flex min-w-[6.2em] flex-none items-center gap-1.5 overflow-hidden pr-1 font-sans text-[12px] whitespace-nowrap @max-[430px]:min-w-0 @max-[430px]:flex-[0_1_auto]"
        title={`${text} · ${info.command}`}
      >
        <ServerDot info={info} />
        <span className={`truncate ${failed ? 'font-medium text-text' : 'text-muted'}`}>{text}</span>
      </span>
      {info.project && (
        // O projeto (pasta onde o comando rodou): com vários `bun dev` abertos, diz qual é este.
        <span
          className="max-w-[16em] min-w-[4ch] flex-[0_1_auto] truncate pr-0.5 font-sans text-[12px] font-medium text-text"
          title={`Projeto: ${info.project}`}
        >
          {info.project}
        </span>
      )}

      {first && !settled ? (
        <>
          <button
            type="button"
            className={`${chip} min-w-0 flex-[0_1_auto] text-accent`}
            title={`${first}\nClique: abre ao lado · Ctrl+clique: no navegador`}
            onClick={(e) => onOpen(first, e.ctrlKey || e.metaKey)}
          >
            <span className="min-w-0 truncate">{displayUrl(first)}</span>
            <ExternalLink aria-hidden size={12} className="flex-none" />
          </button>
          {others.length > 0 && (
            <button
              type="button"
              className={`${chip} flex-none text-muted`}
              title={`Outros endereços:\n${others.join('\n')}\n(clique abre o próximo)`}
              aria-label={`Mais ${others.length} ${others.length === 1 ? 'endereço' : 'endereços'}`}
              onClick={(e) => onOpen(others[0], e.ctrlKey || e.metaKey)}
            >
              +{others.length}
            </button>
          )}
        </>
      ) : (
        <span className={`min-w-0 flex-[0_100_auto] truncate text-muted ${label}`} title={info.command}>
          {info.command}
        </span>
      )}
      {info.upSince != null && !starting && !settled && (
        <span className={`flex-none text-muted ${label}`}>{uptimeLabel(now - info.upSince)}</span>
      )}

      {info.status === 'port-busy' && info.busyPort != null && <PortOwner port={info.busyPort} />}

      <span className="min-w-2 flex-1" />

      {info.errors > 0 && !settled && (
        <button
          type="button"
          className={`${chip} flex-none text-(--tone-red)`}
          title="Ir para o primeiro erro"
          aria-label={`${info.errors} ${info.errors === 1 ? 'erro' : 'erros'}: ir para o primeiro`}
          onClick={() => onJump('error')}
        >
          <CircleX aria-hidden size={12} />
          <span className="tabular-nums">{info.errors}</span>
        </button>
      )}
      {info.status === 'crashed' && (
        <button
          type="button"
          className={`${chip} flex-none text-(--tone-red)`}
          title="Ir para o erro"
          onClick={() => onJump('error')}
        >
          <CircleX aria-hidden size={12} />
          Ver erro
        </button>
      )}
      {info.warnings > 0 && !settled && (
        <button
          type="button"
          className={`${chip} flex-none text-(--tone-yellow)`}
          title="Ir para o primeiro aviso"
          aria-label={`${info.warnings} ${info.warnings === 1 ? 'aviso' : 'avisos'}: ir para o primeiro`}
          onClick={() => onJump('warning')}
        >
          <TriangleAlert aria-hidden size={12} />
          <span className="tabular-nums">{info.warnings}</span>
        </button>
      )}

      <button
        type="button"
        aria-label={restartLabel}
        title={restartLabel}
        aria-disabled={info.status === 'restarting' || undefined}
        className={`${button} flex-none min-w-[9.6em] @max-[430px]:min-w-0 ${
          failed && info.status !== 'restarting' ? '!border-accent !bg-accent !text-on-accent hover:brightness-110' : ''
        } aria-disabled:pointer-events-none aria-disabled:opacity-60`}
        onClick={() => info.status !== 'restarting' && onRestart()}
      >
        <RotateCcw aria-hidden size={12} />
        <span className={label}>{restartLabel}</span>
      </button>
      {!settled &&
        (info.stuck ? (
          <button
            type="button"
            aria-label="Forçar parada"
            title="O processo não saiu com Ctrl+C: encerra ele e os que ele abriu"
            className={`${button} flex-none min-w-[7.4em] text-(--tone-red) @max-[430px]:min-w-0`}
            onClick={onForceStop}
          >
            <Zap aria-hidden size={12} />
            <span className={label}>Forçar parada</span>
          </button>
        ) : (
          <button
            type="button"
            aria-label="Parar"
            title="Parar (Ctrl+C)"
            aria-disabled={info.status === 'stopping' || undefined}
            className={`${button} flex-none min-w-[7.4em] @max-[430px]:min-w-0 aria-disabled:pointer-events-none aria-disabled:opacity-60`}
            onClick={() => info.status !== 'stopping' && onStop()}
          >
            <Square aria-hidden size={11} fill="currentColor" />
            <span className={label}>Parar</span>
          </button>
        ))}
    </div>
  )
}
