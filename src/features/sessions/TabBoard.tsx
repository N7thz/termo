import { Button } from '@ui-sdk/react/button'
import {
  ArrowUpRight,
  Check,
  CircleHelp,
  MessageSquareText,
  Send,
  Shuffle,
  SquareTerminal,
  TriangleAlert,
  X,
} from 'lucide-react'
import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { ReviewStatus } from '../code-review/diff'
import {
  type Badge,
  buildBoard,
  type Card,
  type CardStatus,
  type Check as CheckValue,
  nextOverride,
  type Overrides,
  type SessionPeek,
  type TabSummary,
} from './board'
import { ago, type StateResponse } from './sessions'

const PEEK_MS = 4000
const GIT_MS = 8000
const OVERRIDES_KEY = 'termo.sessions.overrides'

const STATUS: Record<CardStatus, { label: string; color: string; pulse?: boolean }> = {
  working: { label: 'trabalhando', color: 'var(--accent)', pulse: true },
  waiting: { label: 'esperando você', color: 'var(--tone-yellow, var(--accent))' },
  done: { label: 'terminou', color: 'var(--tone-green, var(--muted))' },
  idle: { label: 'parada', color: 'var(--muted)' },
}

const CHECK_COLOR: Record<'ok' | 'no' | 'none', string> = {
  ok: 'var(--tone-green, var(--accent))',
  no: 'var(--tone-red, var(--claude))',
  none: 'var(--muted)',
}

const smallButton =
  'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted'
const chipBase = 'inline-flex h-6 items-center gap-1 rounded-md border border-border px-1.5 text-[11.5px] text-text'
const sectionTitle = 'm-0 flex items-center gap-2 text-[12px] font-semibold tracking-[0.04em] text-muted uppercase'

function readOverrides(): Overrides {
  try {
    return JSON.parse(localStorage.getItem(OVERRIDES_KEY) ?? '{}') as Overrides
  } catch {
    return {}
  }
}

function saveOverrides(o: Overrides) {
  try {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(o))
  } catch {}
}

function CheckIcon({ value }: { value: CheckValue }) {
  if (value === 'ok') return <Check aria-hidden size={12} style={{ color: CHECK_COLOR.ok }} />
  if (value === 'no') return <X aria-hidden size={12} style={{ color: CHECK_COLOR.no }} />
  return <CircleHelp aria-hidden size={12} style={{ color: CHECK_COLOR.none }} />
}

const valueLabel = (v: CheckValue) => (v === 'ok' ? 'sim' : v === 'no' ? 'não' : 'não se sabe')

/** Selo fixo (pronto, commit): só mostra. */
function Seal({
  label,
  value,
  title,
  children,
}: {
  label: string
  value: CheckValue
  title: string
  children?: ReactNode
}) {
  return (
    <span className={chipBase} title={title}>
      <CheckIcon value={value} />
      <span className={value == null ? 'text-muted' : ''}>{label}</span>
      <span className="sr-only">: {valueLabel(value)}</span>
      {children}
    </span>
  )
}

/** Selo lido da resposta (testes, na tela): clicar corrige à mão. */
function ReadSeal({ label, badge, onCycle }: { label: string; badge: Badge; onCycle: () => void }) {
  const source = badge.why
    ? `\n${badge.manual ? 'Marcado por você.' : `Lido da resposta: “${badge.why}”`}`
    : '\nA resposta não diz.'
  return (
    <button
      type="button"
      className={`${chipBase} hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent ${
        badge.manual ? 'border-dashed' : ''
      }`}
      title={`${label}: ${valueLabel(badge.value)}${source}\nClique para corrigir.`}
      aria-label={`${label}: ${valueLabel(badge.value)}${badge.manual ? ', marcado por você' : ''}. Corrigir`}
      onClick={onCycle}
    >
      <CheckIcon value={badge.value} />
      <span className={badge.value == null ? 'text-muted' : ''}>{label}</span>
    </button>
  )
}

function StatusDot({ status }: { status: CardStatus }) {
  const s = STATUS[status]
  return (
    <span className="relative grid size-2.5 flex-none place-items-center" aria-hidden>
      {s.pulse && (
        <span
          className="absolute inset-0 animate-ping rounded-full opacity-40 motion-reduce:animate-none"
          style={{ background: s.color }}
        />
      )}
      <span className="size-2 rounded-full" style={{ background: s.color }} />
    </span>
  )
}

interface CardViewProps {
  card: Card
  now: number
  onGoTo: (key: number) => void
  onRecado: (name: string, text: string) => void
  onCycle: (which: 'tests' | 'screen') => void
}

function TabCard({ card, now, onGoTo, onRecado, onCycle }: CardViewProps) {
  const [writing, setWriting] = useState(false)
  const [text, setText] = useState('')
  const [sent, setSent] = useState(false)
  const [showTalk, setShowTalk] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const { tab, peek } = card
  const status = STATUS[card.status]
  const name = peek?.name ?? null
  const pending = card.pending
  // O estado já aparece no topo do cartão: o aviso não repete ("esperando você" duas vezes).
  const reasons = card.attention.filter((r) => r !== status.label)

  useEffect(() => {
    if (writing) inputRef.current?.focus()
  }, [writing])
  useEffect(() => {
    if (!sent) return
    const t = window.setTimeout(() => setSent(false), 3000)
    return () => window.clearTimeout(t)
  }, [sent])

  const send = () => {
    const msg = text.trim()
    if (!msg || !name) return
    onRecado(name, msg)
    setText('')
    setWriting(false)
    setSent(true)
  }

  const commitTitle =
    pending == null
      ? 'Não deu para ler o git desta pasta.'
      : pending.length === 0
        ? 'Nenhum arquivo editado por esta sessão está sem commit.'
        : `Sem commit:\n${pending.join('\n')}`

  return (
    <article
      className="flex animate-row-in flex-col gap-2.5 rounded-[12px] bg-surface p-4 shadow-tab motion-reduce:animate-none"
      aria-label={`Aba ${tab.num}: ${tab.title}`}
    >
      <header className="flex min-w-0 items-center gap-2.5">
        <StatusDot status={card.status} />
        <span className="flex-none rounded-md bg-highlight px-1.5 py-px text-[11px] text-text tabular-nums">
          {tab.num}
        </span>
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-text" title={tab.title}>
          {tab.title}
        </span>
        <span className="flex-none text-[11.5px]" style={{ color: status.color }}>
          {status.label}
        </span>
      </header>

      <div className="flex min-w-0 items-baseline gap-2 text-[11.5px] text-muted">
        <span className="min-w-0 truncate" title={tab.cwd ?? undefined}>
          {card.project}
        </span>
        {card.activeAt != null && <span className="flex-none">· ativa {ago(card.activeAt, now)}</span>}
        {name && <span className="ml-auto flex-none font-mono text-[11px]">{name}</span>}
      </div>

      <p
        className={`m-0 line-clamp-2 text-[12.5px] ${card.task ? 'text-text' : 'text-muted'}`}
        title={card.task || undefined}
      >
        {card.task || 'Sem pedido ainda'}
      </p>

      {card.plan && (
        <div className="flex items-center gap-2 text-[11.5px] text-muted">
          <div
            className="h-1.5 w-20 flex-none overflow-hidden rounded-full bg-border"
            role="progressbar"
            aria-label="Plano"
            aria-valuenow={card.plan.pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full rounded-full bg-accent" style={{ width: `${card.plan.pct}%` }} />
          </div>
          <span className="flex-none tabular-nums">
            {card.plan.done}/{card.plan.total}
          </span>
          {card.plan.atual && card.plan.done < card.plan.total && (
            <span className="min-w-0 truncate">agora: {card.plan.atual}</span>
          )}
        </div>
      )}

      {/* Antes da primeira resposta os selos não dizem nada: ficam de fora. */}
      {peek?.lastReply && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Seal
            label="pronto"
            value={card.ready}
            title={
              card.ready === 'ok'
                ? 'A sessão terminou o que estava fazendo.'
                : card.ready === 'no'
                  ? 'Ainda trabalhando.'
                  : 'Sem resposta ainda.'
            }
          />
          <ReadSeal label="testes" badge={card.tests} onCycle={() => onCycle('tests')} />
          <ReadSeal label="na tela" badge={card.screen} onCycle={() => onCycle('screen')} />
          <Seal
            label={pending && pending.length > 0 ? `${pending.length} sem commit` : 'commit'}
            value={pending == null ? null : pending.length === 0 ? 'ok' : 'no'}
            title={commitTitle}
          />
        </div>
      )}

      {reasons.length > 0 && (
        <p
          className="m-0 flex items-start gap-1.5 text-[12px] text-text"
          style={{ color: 'var(--tone-yellow, var(--accent))' }}
        >
          <TriangleAlert aria-hidden size={13} className="mt-px flex-none" />
          <span>{reasons.join(' · ')}</span>
        </p>
      )}

      {card.shared.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0" aria-label="Arquivos em comum com outras abas">
          {card.shared.slice(0, 4).map((f) => (
            <li key={f.path} className="flex min-w-0 items-center gap-1.5 text-[11.5px]">
              <Shuffle aria-hidden size={12} className="flex-none text-muted" />
              <span className="min-w-0 flex-1 truncate font-mono text-text" title={f.path}>
                {f.path.split('/').pop()}
              </span>
              <span className="flex-none text-muted">também</span>
              {f.others.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="flex-none rounded-md bg-highlight px-1.5 py-px text-[11px] text-text tabular-nums hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
                  title={`Ir para a aba ${n}`}
                  onClick={() => onGoTo(n)}
                >
                  aba {n}
                </button>
              ))}
            </li>
          ))}
          {card.shared.length > 4 && <li className="text-[11px] text-muted">e mais {card.shared.length - 4}</li>}
        </ul>
      )}

      {showTalk && (
        <div className="flex max-h-60 flex-col gap-2 overflow-y-auto rounded-lg bg-bg/60 px-2.5 py-2 text-[12px]">
          {peek?.lastPrompt || peek?.lastReply ? (
            <>
              {peek.lastPrompt && (
                <p className="m-0 whitespace-pre-wrap text-muted">
                  <span className="font-semibold text-text">Você: </span>
                  {peek.lastPrompt}
                </p>
              )}
              {peek.lastReply && (
                <p className="m-0 whitespace-pre-wrap text-text">
                  <span className="font-semibold">Claude: </span>
                  {peek.lastReply}
                </p>
              )}
            </>
          ) : (
            <p className="m-0 text-muted">Não achei as mensagens desta conversa no disco.</p>
          )}
        </div>
      )}

      {writing && (
        <div className="flex flex-col gap-1.5">
          <textarea
            ref={inputRef}
            rows={2}
            value={text}
            placeholder={`Recado para ${name} (Enter envia, Shift+Enter quebra a linha)`}
            className="w-full resize-none rounded-lg border border-border bg-bg px-2.5 py-1.5 text-[12.5px] text-text placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setWriting(false)
              }
            }}
          />
          <div className="flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate text-[11px] text-muted">
              Vai pelo Gerente, como recado de outra sessão.
            </span>
            <Button className={smallButton} onClick={() => setWriting(false)}>
              Cancelar
            </Button>
            <Button className={`${smallButton} !text-accent`} onClick={send} disabled={!text.trim()}>
              <Send aria-hidden size={13} /> Enviar
            </Button>
          </div>
        </div>
      )}

      <footer className="-mx-1 -mb-1 flex flex-wrap items-center gap-1">
        <Button className={smallButton} onClick={() => onGoTo(tab.key)}>
          <ArrowUpRight aria-hidden size={13} /> Ir para a aba
        </Button>
        {!writing && (
          <Button
            className={smallButton}
            disabled={!name}
            title={name ? `Manda um recado para ${name} pelo Gerente` : 'Essa sessão ainda não tem nome de recado'}
            onClick={() => setWriting(true)}
          >
            <Send aria-hidden size={13} /> {sent ? 'Enviado ao Gerente' : 'Mandar recado'}
          </Button>
        )}
        <Button className={smallButton} aria-expanded={showTalk} onClick={() => setShowTalk((v) => !v)}>
          <MessageSquareText aria-hidden size={13} /> {showTalk ? 'Esconder conversa' : 'Ver conversa'}
        </Button>
      </footer>
    </article>
  )
}

interface Props {
  tabs: readonly TabSummary[]
  state: StateResponse | null
  active: boolean
  now: number
  onGoTo: (key: number) => void
  onRecado: (name: string, text: string) => void
}

/**
 * Parte de cima da página de Sessões: um cartão por aba do Termo com Claude, "Pede atenção" primeiro, os
 * outros por projeto, e as abas sem Claude numa linha no fim.
 */
export function TabBoard({ tabs, state, active, now, onGoTo, onRecado }: Props) {
  const [peeks, setPeeks] = useState<Record<string, SessionPeek>>({})
  const [repos, setRepos] = useState<Record<string, ReviewStatus | null>>({})
  const [overrides, setOverrides] = useState<Overrides>(readOverrides)

  const sessions = useMemo(
    () =>
      tabs
        .filter((t) => t.sessionId)
        .map((t) => [t.sessionId as string, t.cwd] as const)
        .sort(),
    [tabs],
  )
  const sessionsKey = JSON.stringify(sessions)
  const cwds = useMemo(() => [...new Set(tabs.map((t) => t.cwd).filter((c): c is string => !!c))].sort(), [tabs])
  const cwdsKey = cwds.join('\n')

  // biome-ignore lint/correctness/useExhaustiveDependencies: a chave em texto evita reler a cada render
  useEffect(() => {
    if (!active || sessions.length === 0) return
    let alive = true
    const load = () =>
      void Promise.all(
        sessions.map(([id, cwd]) =>
          ipc.sessionPeek(id, cwd).then(
            (p) => [id, p] as const,
            () => [id, null] as const,
          ),
        ),
      ).then((list) => {
        if (!alive) return
        const next: Record<string, SessionPeek> = {}
        for (const [id, p] of list) if (p) next[id] = p
        setPeeks((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next))
      })
    load()
    const t = window.setInterval(load, PEEK_MS)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [active, sessionsKey])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a chave em texto evita reler a cada render
  useEffect(() => {
    if (!active || cwds.length === 0) return
    let alive = true
    const load = () =>
      void Promise.all(
        cwds.map((cwd) =>
          ipc.reviewStatus(cwd).then(
            (r) => [cwd, r ?? null, true] as const,
            () => [cwd, null, false] as const,
          ),
        ),
      ).then((list) => {
        if (!alive) return
        // O git que falhou fica de fora (desconhecido); fora de repositório entra como `null`.
        const next: Record<string, ReviewStatus | null> = {}
        for (const [cwd, r, ok] of list) if (ok) next[cwd] = r
        setRepos((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next))
      })
    load()
    const t = window.setInterval(load, GIT_MS)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [active, cwdsKey])

  const board = useMemo(
    () => buildBoard({ tabs, repos, coord: state?.sessions ?? null, peeks, overrides }),
    [tabs, repos, state, peeks, overrides],
  )

  const cycle = (card: Card, which: 'tests' | 'screen') => {
    const id = card.tab.sessionId
    if (!id) return
    const value = nextOverride(card[which])
    setOverrides((cur) => {
      const entry = { ...cur[id] }
      if (value === undefined) delete entry[which]
      else entry[which] = value
      const next = { ...cur, [id]: entry }
      if (Object.keys(entry).length === 0) delete next[id]
      saveOverrides(next)
      return next
    })
  }

  const renderCards = (cards: Card[]) => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
      {cards.map((c) => (
        <TabCard key={c.tab.key} card={c} now={now} onGoTo={onGoTo} onRecado={onRecado} onCycle={(w) => cycle(c, w)} />
      ))}
    </div>
  )

  const hasClaude = board.attention.length > 0 || board.groups.length > 0

  return (
    <>
      {!hasClaude && <p className="m-0 text-[13px] text-muted">Nenhuma aba com o Claude aberta agora.</p>}

      {board.attention.length > 0 && (
        <section className="flex flex-col gap-3" aria-label="Pede atenção">
          <h2 className={sectionTitle} style={{ color: 'var(--tone-yellow, var(--accent))' }}>
            <TriangleAlert aria-hidden size={13} />
            Pede atenção
            <span className="font-normal tracking-normal normal-case">· {board.attention.length}</span>
          </h2>
          {renderCards(board.attention)}
        </section>
      )}

      {board.groups.map((g) => (
        <section key={g.project} className="flex flex-col gap-3" aria-label={`Abas de ${g.project}`}>
          <h2 className={sectionTitle}>
            <SquareTerminal aria-hidden size={13} />
            {g.project}
          </h2>
          {renderCards(g.cards)}
        </section>
      ))}

      {board.plain.length > 0 && (
        <section className="flex flex-wrap items-center gap-1.5" aria-label="Abas sem Claude">
          <span className="mr-1 text-[11.5px] text-muted">Sem Claude:</span>
          {board.plain.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`${chipBase} max-w-[260px] hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent`}
              title={`${t.title}${t.cwd ? `\n${t.cwd}` : ''}\nIr para a aba`}
              onClick={() => onGoTo(t.key)}
            >
              <span className="flex-none tabular-nums text-muted">{t.num}</span>
              <span className="min-w-0 truncate">{t.title}</span>
              {t.server && (
                <span className="flex-none" style={{ color: 'var(--tone-green, var(--accent))' }}>
                  · {t.server}
                </span>
              )}
            </button>
          ))}
        </section>
      )}
    </>
  )
}

/**
 * Um erro no painel das abas não derruba a página (nem o Termo): mostra o erro e deixa tentar de novo. Embaixo
 * continuam as sessões sem aba e as concluídas.
 */
export class TabBoardBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null }

  static getDerivedStateFromError(err: unknown) {
    return { error: err instanceof Error ? err.message : String(err) }
  }

  render() {
    if (this.state.error == null) return this.props.children
    return (
      <div
        className="flex items-center gap-3 rounded-[12px] border border-border bg-surface p-4 text-[12.5px]"
        role="alert"
      >
        <TriangleAlert
          aria-hidden
          size={14}
          className="flex-none"
          style={{ color: 'var(--tone-red, var(--claude))' }}
        />
        <span className="min-w-0 flex-1 text-text">
          Não deu para montar o painel das abas: <span className="text-muted">{this.state.error}</span>
        </span>
        <Button className={smallButton} onClick={() => this.setState({ error: null })}>
          Tentar de novo
        </Button>
      </div>
    )
  }
}
