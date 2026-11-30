import { useState } from 'react'
import { type LaneEvent, laneCounts, lanes, ticks, WINDOWS, type WindowHours } from './activity'
import type { SessionPeek, TabSummary } from './board'
import { clock } from './sessions'

const WINDOW_KEY = 'termo.sessions.timeline'

const KIND: Record<LaneEvent['kind'], { label: string; color: string }> = {
  prompt: { label: 'Pedido', color: 'var(--muted)' },
  reply: { label: 'Entrega', color: 'var(--accent)' },
  commit: { label: 'Commit', color: 'var(--tone-green, var(--accent))' },
}

function readWindow(): WindowHours {
  try {
    const v = Number(localStorage.getItem(WINDOW_KEY))
    return (WINDOWS as readonly number[]).includes(v) ? (v as WindowHours) : 4
  } catch {
    return 4
  }
}

/** Marca na faixa: pedido é um anel, entrega um ponto cheio e commit um losango. */
function Mark({ e }: { e: LaneEvent }) {
  const { label, color } = KIND[e.kind]
  const shape =
    e.kind === 'prompt'
      ? 'size-2.5 rounded-full border-2 bg-bg'
      : e.kind === 'reply'
        ? 'size-2.5 rounded-full'
        : 'size-2.5 rotate-45 rounded-[2px]'
  return (
    <span
      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${shape} ring-2 ring-surface [transition:scale_160ms_var(--spring)] hover:z-10 hover:scale-150`}
      style={{
        left: `${e.x * 100}%`,
        ...(e.kind === 'prompt' ? { borderColor: color } : { background: color }),
      }}
      title={`${label} · ${clock(e.at)}\n${e.text}`}
    />
  )
}

function Legend() {
  return (
    <span className="flex flex-wrap items-center gap-3 text-[11.5px] text-muted">
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-full border-2" style={{ borderColor: KIND.prompt.color }} />{' '}
        pedido
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-full" style={{ background: KIND.reply.color }} /> entrega
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rotate-45 rounded-[2px]" style={{ background: KIND.commit.color }} />{' '}
        commit
      </span>
    </span>
  )
}

/** Linha do tempo: uma faixa por aba com Claude, com os pedidos, as entregas e os commits das últimas horas. */
export function Timeline({
  tabs,
  peeks,
  now,
  onGoTo,
}: {
  tabs: readonly TabSummary[]
  peeks: Readonly<Record<string, SessionPeek>>
  now: number
  onGoTo: (key: number) => void
}) {
  const [hours, setHours] = useState<WindowHours>(readWindow)
  const list = lanes(tabs, peeks, now, hours)
  const marks = ticks(now, hours)

  const pick = (h: WindowHours) => {
    setHours(h)
    try {
      localStorage.setItem(WINDOW_KEY, String(h))
    } catch {}
  }

  if (list.length === 0) {
    return <p className="m-0 text-[13px] text-muted">Nenhuma aba com o Claude aberta agora.</p>
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Legend />
        <div
          className="ml-auto flex items-center gap-0.5 rounded-lg border border-border p-0.5"
          role="radiogroup"
          aria-label="Janela da linha do tempo"
        >
          {WINDOWS.map((h) => (
            // biome-ignore lint/a11y/useSemanticElements: botões em segmento, como no resto do Termo
            <button
              key={h}
              type="button"
              role="radio"
              aria-checked={hours === h}
              className="h-6 rounded-md px-2 text-[11.5px] text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent aria-checked:bg-surface-hover aria-checked:text-text"
              onClick={() => pick(h)}
            >
              {h} h
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col rounded-[12px] border border-border bg-surface">
        {/* Régua das horas, alinhada com as faixas (mesma coluna da esquerda). */}
        <div className="grid grid-cols-[minmax(120px,180px)_1fr] gap-3 border-b border-border px-3 py-1.5">
          <span className="text-[11px] text-muted">últimas {hours} h</span>
          <div className="relative h-4">
            {marks.map((t) => (
              <span
                key={t.at}
                className="absolute -translate-x-1/2 text-[10.5px] text-muted tabular-nums"
                style={{ left: `${t.x * 100}%` }}
              >
                {t.label}
              </span>
            ))}
          </div>
        </div>
        <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
          {list.map((lane) => {
            const c = laneCounts(lane.events)
            const summary = lane.loading
              ? 'lendo a conversa…'
              : lane.events.length === 0
                ? `nada nas últimas ${hours} h`
                : [
                    c.prompt && `${c.prompt} ${c.prompt === 1 ? 'pedido' : 'pedidos'}`,
                    c.reply && `${c.reply} ${c.reply === 1 ? 'entrega' : 'entregas'}`,
                    c.commit && `${c.commit} ${c.commit === 1 ? 'commit' : 'commits'}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')
            return (
              <li key={lane.tab.key} className="grid grid-cols-[minmax(120px,180px)_1fr] items-center gap-3 px-3 py-2">
                <button
                  type="button"
                  className="flex min-w-0 flex-col items-start rounded-md px-1 py-0.5 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
                  title={`${lane.tab.title}\nIr para a aba`}
                  onClick={() => onGoTo(lane.tab.key)}
                >
                  <span className="flex w-full min-w-0 items-center gap-1.5 text-[12.5px] text-text">
                    <span className="flex-none text-muted tabular-nums">{lane.tab.num}</span>
                    <span className="min-w-0 truncate">{lane.tab.title}</span>
                  </span>
                  <span className="w-full text-[11px] leading-snug text-muted">{summary}</span>
                </button>
                <div className="relative h-6">
                  {marks.map((t) => (
                    <span
                      key={t.at}
                      aria-hidden
                      className="absolute inset-y-0 w-px bg-border"
                      style={{ left: `${t.x * 100}%` }}
                    />
                  ))}
                  <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-border" />
                  {lane.events.map((e, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: duas marcas podem ter a mesma hora
                    <Mark key={`${e.at}-${i}`} e={e} />
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
