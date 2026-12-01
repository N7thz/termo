import { useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { type PortInfo, processLabel } from './ports'

const BUTTON =
  'inline-flex h-6 flex-none cursor-pointer items-center rounded-md px-2 font-sans text-[11.5px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-50'

/**
 * Confirmação em linha de "encerrar o processo" (um diálogo fecharia o painel suspenso por trás).
 * O foco começa em Cancelar.
 */
export function KillConfirm({ port, onDone }: { port: PortInfo; onDone: (killed: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => cancel.current?.focus(), [])

  const kill = () => {
    setBusy(true)
    setError(null)
    ipc.portKill(port.port, port.pid).then(
      () => onDone(true),
      (err) => {
        setBusy(false)
        setError(String(err))
      },
    )
  }

  return (
    <span
      role="alertdialog"
      aria-label={`Encerrar ${processLabel(port)}?`}
      className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5 font-sans text-[11.5px]"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        onDone(false)
      }}
    >
      <span
        className={`min-w-0 flex-1 truncate ${error ? 'text-(--tone-red)' : 'text-text'}`}
        title={error ?? undefined}
      >
        {error ?? `Encerrar ${processLabel(port)} (PID ${port.pid}) e o que ele abriu?`}
      </span>
      <button
        type="button"
        ref={cancel}
        className={`${BUTTON} text-muted hover:bg-surface-hover`}
        onClick={() => onDone(false)}
      >
        Cancelar
      </button>
      <button
        type="button"
        disabled={busy}
        className={`${BUTTON} text-(--tone-red) hover:bg-surface-hover`}
        onClick={kill}
      >
        {busy ? 'Encerrando…' : 'Encerrar'}
      </button>
    </span>
  )
}
