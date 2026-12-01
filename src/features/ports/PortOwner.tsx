import { Square } from 'lucide-react'
import { useState } from 'react'
import { KillConfirm } from './KillConfirm'
import { ownersOf, processLabel } from './ports'
import { tabOfPty } from './tabs'
import { usePorts } from './usePorts'

/**
 * No "porta ocupada": quem está na porta (processo, PID e aba) e Encerrar, com confirmação. Porta liberada,
 * avisa; daí é só "Tentar de novo".
 */
export function PortOwner({ port, className = '' }: { port: number; className?: string }) {
  const { ports, refresh } = usePorts(true)
  const [asking, setAsking] = useState(false)
  if (!ports) return null
  const [owner] = ownersOf(ports, port)
  if (!owner) {
    return (
      <span role="status" className="min-w-0 truncate font-sans text-[12px] text-muted">
        Porta {port} livre agora
      </span>
    )
  }
  if (asking) {
    return (
      <KillConfirm
        port={owner}
        onDone={() => {
          setAsking(false)
          void refresh()
        }}
      />
    )
  }
  const tab = tabOfPty(owner.ptyId)
  const where = tab ? tab.label : owner.otherWindow ? 'aba de outra janela' : null
  const text = `${processLabel(owner)} · PID ${owner.pid}${where ? ` · ${where}` : ''}`
  return (
    <span className={`flex min-w-0 flex-[0_1_auto] items-center gap-1.5 font-sans text-[12px] ${className}`}>
      <span className="min-w-0 truncate text-muted" title={`A porta ${port} está com ${text}`}>
        com {text}
      </span>
      {!owner.protected && (
        <button
          type="button"
          className="inline-flex h-6 flex-none cursor-pointer items-center gap-1 rounded-md border border-border px-1.5 text-(--tone-red) hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
          title={`Encerrar ${processLabel(owner)} para liberar a porta ${port}`}
          onClick={() => setAsking(true)}
        >
          <Square aria-hidden size={10} fill="currentColor" />
          Encerrar
        </button>
      )}
    </span>
  )
}
