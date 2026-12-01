import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover'
import { Settings2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { UsageSettings } from '../../shared/types'
import { type ClaudeLine, formatCost } from '../claude-bar/claude'
import {
  type ClaudeUsage,
  charge,
  clock,
  crossedMark,
  elapsedFraction,
  emptiesAt,
  FIVE_HOURS,
  isStale,
  litSegments,
  type Mood,
  moodOf,
  primary,
  readAgo,
  resetsIn,
  SEVEN_DAYS,
  type UsageWindow,
  weeklyAlert,
} from './usage'

const POLL_MS = 15_000
const SEGMENTS = 5
/** Marcas já avisadas por janela de 5 h; no localStorage para valer entre janelas e reinícios do Termo. */
const NOTIFIED_KEY = 'termo.usage.notified'

// Só cores do tema: os tons ANSI (--tone-*) e o texto apagado.
const MOOD_COLOR: Record<Mood, string> = {
  happy: 'var(--tone-green, var(--accent))',
  ok: 'var(--tone-yellow, var(--accent))',
  tired: 'var(--tone-red, var(--claude))',
  empty: 'var(--tone-red, var(--claude))',
  unknown: 'var(--muted)',
}

const PANEL =
  'm-0 flex w-[min(320px,calc(100vw-24px))] origin-(--transform-origin) flex-col overflow-hidden rounded-[12px] border border-hairline bg-material-thick p-0 text-text shadow-pop backdrop-blur-[28px] backdrop-saturate-180 outline-none [transition:opacity_120ms_ease-out,scale_160ms_var(--spring-soft)] data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-starting-style:scale-[0.97] data-starting-style:opacity-0 reduced-transparency:bg-surface reduced-transparency:backdrop-blur-none motion-reduce:scale-100'

/** Rosto do mascote em pixel art (7×6), um por humor. `x` acende o pixel. */
const FACES: Record<Mood, string[]> = {
  happy: ['.x...x.', '.x...x.', '.......', 'x.....x', '.xxxxx.', '.......'],
  ok: ['.x...x.', '.x...x.', '.......', '.......', '.xxxxx.', '.......'],
  tired: ['.......', 'xx...xx', '.......', '.......', '..xxx..', '.x...x.'],
  empty: ['x.x.x.x', '.x...x.', 'x.x.x.x', '.......', '..xxx..', '.x...x.'],
  unknown: ['.......', '.x...x.', '.......', '.......', '..xxx..', '.......'],
}

function Mascot({ mood }: { mood: Mood }) {
  const px = FACES[mood].flatMap((row, y) => [...row].map((c, x) => (c === 'x' ? { x, y } : null)).filter(Boolean))
  return (
    <svg width={14} height={12} viewBox="0 0 7 6" shapeRendering="crispEdges" aria-hidden className="flex-none">
      {px.map((p) => p && <rect key={`${p.x}-${p.y}`} x={p.x} y={p.y} width={1} height={1} fill="currentColor" />)}
    </svg>
  )
}

function Battery({ level, color }: { level: number | null; color: string }) {
  const lit = level == null ? 0 : litSegments(level, SEGMENTS)
  return (
    <svg width={26} height={12} viewBox="0 0 26 12" shapeRendering="crispEdges" aria-hidden className="flex-none">
      <rect x={0.5} y={0.5} width={22} height={11} fill="none" stroke="currentColor" strokeOpacity={0.6} />
      <rect x={23} y={3.5} width={2} height={5} fill="currentColor" fillOpacity={0.6} />
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <rect
          // biome-ignore lint/suspicious/noArrayIndexKey: os segmentos são fixos
          key={i}
          x={2 + i * 4}
          y={2}
          width={3}
          height={8}
          fill={i < lit ? color : 'currentColor'}
          fillOpacity={i < lit ? 1 : 0.12}
        />
      ))}
    </svg>
  )
}

/** "12 min", "1 h 05". */
function span(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000))
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}

function readNotified(): { key: number; marks: number[] } {
  try {
    const v = JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? 'null')
    if (v && typeof v.key === 'number' && Array.isArray(v.marks)) return v
  } catch {}
  return { key: -1, marks: [] }
}

function writeNotified(v: { key: number; marks: number[] }) {
  try {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(v))
  } catch {}
}

/** Uma janela no painel: uso, barra com a marca do tempo que já passou, recomeço e previsão. */
function WindowRow({
  label,
  w,
  length,
  readAt,
  now,
}: {
  label: string
  w: UsageWindow | null
  length: number
  readAt: number
  now: number
}) {
  const level = charge(w, now)
  if (level == null || !w) {
    return (
      <div className="flex justify-between text-[12.5px]">
        <span>{label}</span>
        <span className="text-muted">sem dados</span>
      </div>
    )
  }
  const used = 100 - level
  const color = MOOD_COLOR[moodOf(level)]
  const reset = w.resetsAt != null && w.resetsAt > now ? w.resetsAt : null
  const elapsed = reset ? elapsedFraction(w, length, now) : null
  const empty = emptiesAt(w, length, readAt, now)
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between text-[12.5px]">
        <span>{label}</span>
        <span className="text-muted tabular-nums">{used}% usados</span>
      </div>
      <div aria-hidden className="relative h-1.5 overflow-hidden rounded-full bg-border">
        <div className="h-full rounded-full" style={{ width: `${used}%`, background: color }} />
        {/* Onde a janela está no tempo: uso à direita da marca é ritmo acima do sustentável. */}
        {elapsed != null && (
          <div className="absolute top-0 h-full w-px bg-text opacity-60" style={{ left: `${elapsed * 100}%` }} />
        )}
      </div>
      <div className="text-[11.5px] text-muted tabular-nums">
        {reset ? `Recomeça ${clock(reset, now)} · ${resetsIn(reset, now)}` : 'Recomeçou'}
      </div>
      {empty != null && (
        <div className="text-[11.5px]" style={{ color: MOOD_COLOR.tired }}>
          No ritmo atual, acaba por volta de {clock(empty, now)}
        </div>
      )}
    </div>
  )
}

interface Props {
  settings: UsageSettings
  /** pty da aba ativa, lido quando o painel abre (só aba do Claude tem linha de status). */
  activePtyId: () => number | null | undefined
  onOpenSettings: () => void
}

/**
 * Bateria em pixel art com o uso da sessão atual do Claude (janela de 5 h) e um mascote que muda de
 * humor com a carga e o ritmo. O limite semanal aparece ao lado quando está baixo e é ele que vai
 * travar. O clique abre um painel com as duas janelas e a aba ativa; perto do fim da sessão, um aviso
 * do Windows.
 */
export function UsageBattery({ settings, activePtyId, onOpenSettings }: Props) {
  const [usage, setUsage] = useState<ClaudeUsage | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [open, setOpen] = useState(false)
  const [line, setLine] = useState<ClaudeLine | null>(null)
  const ptyRef = useRef(activePtyId)
  ptyRef.current = activePtyId

  useEffect(() => {
    let alive = true
    const load = () =>
      ipc
        .claudeUsage()
        .then((u) => {
          if (!alive) return
          setUsage(u)
          setNow(Date.now())
        })
        .catch(() => {})
    void load()
    const timer = window.setInterval(load, POLL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [])

  // A aba ativa só é lida com o painel aberto (e atualizada no mesmo ritmo dos limites).
  // biome-ignore lint/correctness/useExhaustiveDependencies: `now` muda a cada leitura dos limites
  useEffect(() => {
    if (!open) return
    const id = ptyRef.current()
    if (id == null) return setLine(null)
    let alive = true
    ipc.claudeLine(id).then(
      (l) => alive && setLine(l),
      () => alive && setLine(null),
    )
    return () => {
      alive = false
    }
  }, [open, now])

  // Aviso do Windows ao passar de 80% e de 95% da sessão, uma vez por janela.
  useEffect(() => {
    const w = usage?.fiveHour
    if (!settings.notify || !w || w.resetsAt == null || w.resetsAt <= Date.now()) return
    // O recomeço pode variar alguns segundos entre leituras: a janela é identificada em blocos de 10 min.
    const key = Math.round(w.resetsAt / 600_000)
    const saved = readNotified()
    const marks = saved.key === key ? saved.marks : []
    const mark = crossedMark(w.usedPct, marks)
    if (mark == null) return
    writeNotified({ key, marks: [...marks, mark] })
    const t = Date.now()
    void ipc
      .notify(
        `Claude: ${mark}% da sessão usados`,
        `A sessão recomeça ${clock(w.resetsAt, t)} (${resetsIn(w.resetsAt, t)}).`,
      )
      .catch(() => {})
  }, [usage, settings.notify])

  const top = primary(usage, now, settings.mode)
  const week = settings.mode === 'session' ? weeklyAlert(usage, now, settings.weekAlert) : null
  const stale = isStale(usage?.updatedAt ?? 0, now)
  const topWindow = top?.which === 'semana' ? usage?.sevenDay : usage?.fiveHour
  const topLength = top?.which === 'semana' ? SEVEN_DAYS : FIVE_HOURS
  const forecast = topWindow ? emptiesAt(topWindow, topLength, usage?.updatedAt ?? 0, now) : null

  // A bateria tem a cor da carga; o mascote reage ao que de fato vai travar (a semana, se avisa) e
  // fica cansado antes da hora quando o ritmo esgota a janela antes do recomeço.
  const color = MOOD_COLOR[moodOf(top?.level ?? null)]
  let mood = moodOf(week ?? top?.level ?? null)
  if (forecast != null && (mood === 'happy' || mood === 'ok')) mood = 'tired'

  // Sessão zerada: o útil é saber quando volta.
  const backAt = top?.level === 0 && topWindow?.resetsAt ? topWindow.resetsAt : null
  const label = backAt ? `volta ${clock(backAt, now)}` : top ? `${top.level}%` : '—'
  const ago = readAgo(usage?.updatedAt ?? 0, now)
  const summary = top
    ? [
        `Uso do Claude: ${top.level}% livre ${top.which === '5h' ? 'na sessão' : 'na semana'}`,
        week != null && `semana com ${week}% livre`,
        forecast != null && `no ritmo atual acaba por volta de ${clock(forecast, now)}`,
        stale && ago && `leitura de ${ago}`,
      ]
        .filter(Boolean)
        .join('; ')
    : 'Uso do Claude: sem dados ainda'

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger
        className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[11.5px] text-muted tabular-nums hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent data-open:bg-border"
        aria-label={summary}
        title={summary}
      >
        <span style={{ color: mood === 'unknown' ? undefined : MOOD_COLOR[mood] }}>
          <Mascot mood={mood} />
        </span>
        {/* Leitura velha fica apagada: o uso pode ter subido em outra máquina ou no site. */}
        <span className={`inline-flex items-center gap-1.5 ${stale ? 'opacity-45' : ''}`}>
          <Battery level={top?.level ?? null} color={color} />
          {/* Largura de "100%": a barra de título não anda quando a carga muda. */}
          <span className="inline-block min-w-[4.2ch] text-left">
            {label}
            {/* Sem a janela de 5 h (ou no modo do mais apertado), avisa de qual limite é a carga. */}
            {top?.which === 'semana' && !backAt && <span className="ml-1 text-[10px]">sem</span>}
          </span>
        </span>
        {week != null && (
          <span className="text-[10px]" style={{ color: MOOD_COLOR[moodOf(week)] }}>
            sem {week}%
          </span>
        )}
      </PopoverTrigger>
      {/* role=dialog explícito: o painel do navegador (webview nativo, por cima do HTML) se esconde ao ver um. */}
      <PopoverContent role="dialog" className={PANEL} side="bottom" align="end" sideOffset={6} collisionPadding={8}>
        <div className="flex items-center gap-1 border-b border-hairline px-3 py-2">
          <PopoverTitle className="m-0 flex-1 text-[13px] font-semibold">Uso do Claude</PopoverTitle>
          <button
            type="button"
            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11.5px] text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
            onClick={() => {
              setOpen(false)
              onOpenSettings()
            }}
          >
            <Settings2 aria-hidden size={13} />
            Configurar
          </button>
        </div>
        <div className="flex flex-col gap-3 px-3 py-3">
          {usage && (usage.fiveHour || usage.sevenDay) ? (
            <>
              <WindowRow
                label="Sessão atual (5 h)"
                w={usage.fiveHour}
                length={FIVE_HOURS}
                readAt={usage.updatedAt}
                now={now}
              />
              <WindowRow label="Semana" w={usage.sevenDay} length={SEVEN_DAYS} readAt={usage.updatedAt} now={now} />
            </>
          ) : usage && !usage.tracking ? (
            <p className="m-0 text-[12.5px]">
              O statusLine do seu Claude Code não é um comando; o Termo não consegue ler os limites.
            </p>
          ) : (
            <p className="m-0 text-[12.5px]">Abra o Claude Code numa aba e mande uma mensagem para ler os limites.</p>
          )}
          {line && (
            <div className="flex flex-col gap-0.5 border-t border-hairline pt-2.5 text-[12px]">
              <span className="text-[11px] font-semibold tracking-[0.01em] text-muted uppercase">Esta aba</span>
              <span className="tabular-nums">
                {[
                  formatCost(line.costUsd),
                  line.contextPct != null && `contexto ${Math.round(line.contextPct)}%`,
                  line.durationMs != null && span(line.durationMs),
                ]
                  .filter(Boolean)
                  .join(' · ') || 'sem dados ainda'}
              </span>
            </div>
          )}
          {ago && (
            <span className="text-[11px] text-muted">
              Lido do Claude Code {ago}
              {stale && '; o uso pode ter subido em outra máquina ou no site.'}
            </span>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
