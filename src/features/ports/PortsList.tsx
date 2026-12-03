import { Copy, ExternalLink, Square, SquareArrowOutUpRight } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { copyText } from '../../lib/clipboard'
import { Scroller } from '../../lib/Scroller'
import { SkeletonRows } from '../../lib/Skeleton'
import { openLink } from '../browser/links'
import { KillConfirm } from './KillConfirm'
import { groupPorts, type PortInfo, portUrl, processLabel, reachableFromNetwork } from './ports'
import { goToTab, tabOfPty } from './tabs'
import { usePorts } from './usePorts'

const ICON_BUTTON =
  'inline-flex size-7 flex-none cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-disabled:cursor-default aria-disabled:opacity-35'
const GROUP = 'px-2 pt-2 pb-1 text-[10px] font-semibold tracking-[0.06em] text-muted uppercase'

/** Portas TCP em escuta na máquina, com o processo e a aba (a aba "Ports" do VS Code). */
export function PortsList({ onLeave }: { onLeave: () => void }) {
  const { ports, error, refresh } = usePorts(true)
  const [query, setQuery] = useState('')
  const [showSystem, setShowSystem] = useState(false)
  const [asking, setAsking] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const row = (p: PortInfo) => {
    const id = `${p.port}:${p.pid}`
    const url = portUrl(p)
    const tab = tabOfPty(p.ptyId)
    const where = tab?.label ?? (p.otherWindow ? 'aba de outra janela' : null)
    if (asking === id) {
      return (
        <li key={id} className="flex min-h-11 items-center gap-2 rounded-md bg-surface-hover px-2 py-1">
          <span className="flex-none font-mono text-[12.5px] font-medium tabular-nums">{p.port}</span>
          <KillConfirm
            port={p}
            onDone={() => {
              setAsking(null)
              void refresh()
            }}
          />
        </li>
      )
    }
    return (
      <li key={id} className="flex items-center gap-0.5 rounded-md py-0.5 pr-1 pl-2 hover:bg-surface-hover">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-baseline gap-2 text-[12.5px]">
            <span className="flex-none font-mono font-medium tabular-nums">{p.port}</span>
            <span className="min-w-0 truncate" title={`${p.addresses.join(', ')}\nPID ${p.pid}`}>
              {processLabel(p)}
            </span>
            {reachableFromNetwork(p) && (
              <span
                className="flex-none text-[10.5px] text-muted"
                title="Aceita conexões de outras máquinas da rede, não só desta"
              >
                rede
              </span>
            )}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted">
            <span className="flex-none tabular-nums">{copied === id ? 'Endereço copiado' : `PID ${p.pid}`}</span>
            {where && (
              <>
                <span aria-hidden className="opacity-50">
                  ·
                </span>
                <span className="min-w-0 truncate">{where}</span>
              </>
            )}
          </span>
        </span>
        <button
          type="button"
          className={ICON_BUTTON}
          aria-label={`Abrir ${url}`}
          title={`Abrir ${url}\nClique: ao lado · Ctrl+clique: no navegador`}
          onClick={(e) => {
            onLeave()
            openLink(url, e.ctrlKey || e.metaKey)
          }}
        >
          <ExternalLink aria-hidden size={14} />
        </button>
        <button
          type="button"
          className={ICON_BUTTON}
          aria-label={`Copiar ${url}`}
          title="Copiar o endereço"
          onClick={() => void copyText(url).then((ok) => ok && setCopied(id))}
        >
          <Copy aria-hidden size={13} />
        </button>
        <button
          type="button"
          className={ICON_BUTTON}
          aria-label={tab ? `Ir para a ${tab.label}` : 'Sem aba desta janela'}
          title={tab ? `Ir para a ${tab.label}` : 'Não veio de uma aba desta janela'}
          aria-disabled={!tab || undefined}
          onClick={() => {
            if (!tab) return
            onLeave()
            goToTab(tab.key)
          }}
        >
          <SquareArrowOutUpRight aria-hidden size={13} />
        </button>
        <button
          type="button"
          className={`${ICON_BUTTON} hover:text-(--tone-red)`}
          aria-label={`Encerrar ${processLabel(p)}`}
          title={p.protected ? 'Processo do Windows ou do próprio Termo' : 'Encerrar o processo'}
          aria-disabled={p.protected || undefined}
          onClick={() => !p.protected && setAsking(id)}
        >
          <Square aria-hidden size={11} fill="currentColor" />
        </button>
      </li>
    )
  }

  const groups = ports ? groupPorts(ports, query, showSystem) : null
  const section = (title: string, list: PortInfo[]): ReactNode =>
    list.length > 0 && (
      <>
        <h3 className={`m-0 ${GROUP}`}>{title}</h3>
        <ul className="m-0 flex list-none flex-col gap-px p-0">{list.map(row)}</ul>
      </>
    )

  return (
    <>
      <div className="border-b border-hairline px-3 py-1.5">
        <input
          type="search"
          aria-label="Filtrar as portas"
          placeholder="Filtrar por porta, processo ou PID…"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          className="w-full rounded-[7px] border border-border bg-field px-2 py-1 text-[12.5px] text-text outline-none placeholder:text-muted focus-visible:border-accent"
        />
      </div>
      <Scroller className="min-h-0 flex-1">
        <div className="p-1.5">
          {error && (
            <p role="alert" className="m-0 px-2 py-2 text-[12.5px] text-(--tone-red)">
              Não deu para listar as portas: {error}
            </p>
          )}
          {!ports && !error && <SkeletonRows label="Carregando as portas" sub rowClassName="px-2 py-1" />}
          {groups && groups.tabs.length + groups.others.length === 0 && (
            <p className="m-0 px-2 py-4 text-center text-[12.5px] text-muted">
              {query.trim() ? 'Nenhuma porta com esse filtro.' : 'Nenhuma porta em escuta.'}
            </p>
          )}
          {groups && section('Das abas', groups.tabs)}
          {groups && section('Outras', groups.others)}
          {groups && (groups.hidden > 0 || showSystem) && (
            <button
              type="button"
              className="mt-1 w-full cursor-pointer rounded-md px-2 py-1 text-left text-[11.5px] text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              onClick={() => setShowSystem((v) => !v)}
            >
              {showSystem ? 'Esconder as do Windows' : `Mostrar as do Windows (${groups.hidden})`}
            </button>
          )}
        </div>
      </Scroller>
    </>
  )
}
