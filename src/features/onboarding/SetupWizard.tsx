import { Button } from '@ui-sdk/react/button'
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/react/field'
import { Input } from '@ui-sdk/react/input'
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import type { ITheme } from '@xterm/xterm'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  FolderOpen,
  Palette,
  Plus,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { Scroller } from '../../lib/Scroller'
import { SkeletonRows } from '../../lib/Skeleton'
import { actionButton } from '../../lib/ui'
import { MAX_PROFILES } from '../../shared/settings'
import type { Profile, Settings, ShellInfo } from '../../shared/types'
import { ConfigTransferSection } from '../config-io/ConfigTransferSection'
import { pickFolder } from '../folder-picker/pickFolder'
import { createProfile, PROFILE_COLORS, profileColorCss, TONE_LABELS } from '../profiles/profiles'
import { FontSettingsSection, segmented, segmentIndicator, segmentItem } from '../settings/FontSettingsSection'
import {
  CARD,
  DESCRIPTION,
  HEADING,
  INPUT,
  SaveIndicator,
  type SaveStatus,
  SWITCH,
  THUMB,
  Toggle,
} from '../settings/SettingsPage'
import { SystemSettingsSection } from '../settings/SystemSettingsSection'
import { ModeIcon } from '../shell-profiles/ModeIcon'
import { DEFAULT_DARK, DEFAULT_LIGHT, findTheme, SYSTEM_THEME } from '../theme/themes'

const STEPS = [
  { id: 'welcome', label: 'Boas-vindas' },
  { id: 'look', label: 'Aparência' },
  { id: 'terminal', label: 'Shell e pasta' },
  { id: 'profiles', label: 'Perfis' },
  { id: 'system', label: 'Claude e sistema' },
] as const

const PRIMARY =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-[7px] bg-accent px-3.5 text-[13px] font-[560] text-on-accent [transition:filter_140ms_ease-out,scale_400ms_var(--spring)] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.96] motion-reduce:active:scale-100'
const SECONDARY = `${actionButton} h-8 text-[13px]`
const OPTION =
  'flex min-h-10 w-full items-center gap-3 rounded-lg border border-hairline px-3 py-2 text-left text-[13px] [transition:background-color_140ms_ease-out,border-color_140ms_ease-out,scale_300ms_var(--spring)] hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent active:scale-[0.99] aria-checked:border-accent aria-checked:bg-surface-hover motion-reduce:active:scale-100'

interface Props {
  settings: Settings
  /** Grava na hora; a promessa falha se o disco recusar. */
  onChange: (patch: Partial<Settings>) => Promise<unknown>
  /** Cores do terminal do tema ativo, para a prévia. */
  terminal: ITheme
  onOpenThemes: () => void
  /** Concluído ou pulado: o App grava `setupDone` e abre a primeira aba. */
  onFinish: () => void
}

/**
 * Primeiro acesso: assistente em passos sobre o terminal (tema e fonte, shell e pasta, perfis, Claude e
 * sistema). Cada mudança grava na hora, como em Configurações; pular guarda o que já foi escolhido.
 */
export function SetupWizard({ settings, onChange, terminal, onOpenThemes, onFinish }: Props) {
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState<'next' | 'prev'>('next')
  const [status, setStatus] = useState<SaveStatus>({ kind: 'idle' })
  const rootRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const last = STEPS.length - 1

  const save = useCallback(
    (patch: Partial<Settings>) => {
      clearTimeout(savedTimer.current)
      onChange(patch).then(
        () => {
          setStatus({ kind: 'saved' })
          savedTimer.current = setTimeout(() => setStatus({ kind: 'idle' }), 1800)
        },
        () => setStatus({ kind: 'error', patch }),
      )
    },
    [onChange],
  )
  useEffect(() => () => clearTimeout(savedTimer.current), [])

  const go = (to: number) => {
    if (to < 0 || to > last || to === step) return
    setDir(to > step ? 'next' : 'prev')
    setStep(to)
  }
  const next = () => (step === last ? onFinish() : go(step + 1))

  // Cada passo novo começa pelo título (leitor de tela anuncia; Tab segue para o primeiro controle).
  // biome-ignore lint/correctness/useExhaustiveDependencies: só quando o passo muda
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [step])

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.defaultPrevented) return
    const target = e.target as HTMLElement
    const typing = target.closest('input, textarea, select, [contenteditable="true"]') != null
    if (e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault()
      return go(step + (e.key === 'ArrowRight' ? 1 : -1))
    }
    if (e.key === 'Escape' && !typing) {
      e.preventDefault()
      return go(step - 1)
    }
    if (e.key === 'Enter' && !typing && !target.closest('button, a, [role="radio"], [role="switch"]')) {
      e.preventDefault()
      return next()
    }
    if (e.key === 'Tab') trapTab(e, rootRef.current)
  }

  return (
    <section
      ref={rootRef}
      aria-labelledby="setup-title"
      aria-modal="true"
      role="dialog"
      className="absolute inset-0 z-10 flex animate-fade-in flex-col bg-bg text-text motion-reduce:animate-none"
      onKeyDown={onKeyDown}
    >
      <header className="flex items-center gap-4 border-b border-hairline px-5 py-3">
        <span id="setup-title" className="text-[15px] font-semibold tracking-[0.01em]">
          Primeiro acesso
        </span>
        <Progress step={step} onGo={go} />
        <SaveIndicator status={status} onRetry={save} />
        <div className="flex-1" />
        <Button className={`${actionButton} text-[12.5px]`} onClick={onFinish}>
          Pular tudo
        </Button>
      </header>

      <Scroller className="min-h-0 flex-1" contentClassName="px-6 py-8">
        <div
          key={step}
          className={`mx-auto flex max-w-170 flex-col gap-5 pb-8 motion-reduce:animate-fade-in ${dir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
        >
          <div className="flex flex-col gap-1.5">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="m-0 text-[20px] font-semibold tracking-[-0.005em] outline-none"
            >
              {TITLES[step]}
            </h1>
            <p className="m-0 max-w-140 text-[13px]/relaxed text-muted">{LEADS[step]}</p>
          </div>
          {step === 0 && <WelcomeStep settings={settings} onChange={onChange} />}
          {step === 1 && <LookStep settings={settings} save={save} terminal={terminal} onOpenThemes={onOpenThemes} />}
          {step === 2 && <TerminalStep settings={settings} save={save} />}
          {step === 3 && <ProfilesStep settings={settings} save={save} />}
          {step === 4 && <SystemStep settings={settings} save={save} />}
        </div>
      </Scroller>

      <footer className="flex items-center gap-3 border-t border-hairline px-5 py-3">
        {/* Invisível no primeiro passo para o Continuar não pular de lugar. */}
        <Button
          className={`${SECONDARY} ${step === 0 ? 'invisible' : ''}`}
          onClick={() => go(step - 1)}
          aria-hidden={step === 0 || undefined}
          tabIndex={step === 0 ? -1 : undefined}
        >
          <ArrowLeft size={14} aria-hidden /> Voltar
        </Button>
        <div className="flex-1" />
        <span className="text-[11.5px] text-muted max-sm:hidden">Tudo continua em Configurações</span>
        <Button className={PRIMARY} onClick={next}>
          {step === 0 ? 'Configurar' : step === last ? 'Começar' : 'Continuar'}
          {step === last ? <Check size={14} aria-hidden /> : <ArrowRight size={14} aria-hidden />}
        </Button>
      </footer>
    </section>
  )
}

const TITLES = ['Boas-vindas ao Termo', 'Aparência', 'Shell e pasta inicial', 'Perfis', 'Claude e sistema'] as const

const LEADS = [
  'Em cerca de um minuto o terminal fica do seu jeito. Cada escolha é gravada na hora e pode ser mudada depois em Configurações.',
  'O tema vale para a janela toda e para o terminal. A fonte também: interface e terminal usam a mesma.',
  'O shell e a pasta onde as abas novas abrem. Cada perfil pode ter uma pasta própria no próximo passo.',
  'Cada perfil tem as suas abas, uma cor na moldura da janela e uma pasta inicial. Troque de perfil pela lateral.',
  'Como o Termo abre e o que ele faz quando está em segundo plano.',
] as const

/** Pontos dos passos; abaixo de 640px vira "2 de 5". */
function Progress({ step, onGo }: { step: number; onGo: (i: number) => void }) {
  return (
    <nav aria-label="Passos" className="flex items-center gap-1">
      <span className="text-[12px] text-muted tabular-nums sm:hidden">
        {step + 1} de {STEPS.length}
      </span>
      <ol className="m-0 flex list-none items-center gap-1 p-0 max-sm:hidden">
        {STEPS.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              aria-label={`Passo ${i + 1} de ${STEPS.length}: ${s.label}`}
              aria-current={i === step ? 'step' : undefined}
              onClick={() => onGo(i)}
              className="group flex h-6 items-center rounded-full px-1 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span
                className={`block h-1.5 rounded-full [transition:width_300ms_var(--spring),background-color_160ms_ease-out] motion-reduce:transition-none ${
                  i === step ? 'w-5 bg-accent' : i < step ? 'w-1.5 bg-text/60' : 'w-1.5 bg-border group-hover:bg-muted'
                }`}
              />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className={`${CARD} gap-3`}>
      {title && <h2 className={HEADING}>{title}</h2>}
      {children}
    </div>
  )
}

// ---- 1. Boas-vindas ----

const OUTLINE = [
  { icon: Palette, label: 'Aparência', text: 'tema, fonte e tamanho' },
  { icon: FolderOpen, label: 'Shell e pasta', text: 'onde as abas novas abrem' },
  { icon: Users, label: 'Perfis', text: 'trabalho, pessoal e o que mais quiser' },
  { icon: Settings2, label: 'Claude e sistema', text: 'abertura, avisos, bandeja e atalho' },
]

function WelcomeStep({ settings, onChange }: { settings: Settings; onChange: Props['onChange'] }) {
  return (
    <>
      <Card>
        <div className="flex items-center gap-3">
          <img src="/boot-icon.png" alt="" className="size-9 flex-none" draggable={false} />
          <div className="flex min-w-0 flex-col">
            <span className="text-[14px] font-semibold">Quatro passos curtos</span>
            <span className="text-[12px] text-muted">Pule qualquer um: o que ficar sem escolha usa o padrão.</span>
          </div>
        </div>
        <ol className="m-0 grid list-none gap-1 p-0 sm:grid-cols-2">
          {OUTLINE.map(({ icon: Icon, label, text }) => (
            <li key={label} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px]">
              <Icon size={15} aria-hidden className="flex-none text-accent" />
              <span className="min-w-0">
                <span className="block">{label}</span>
                <span className="block truncate text-[11.5px] text-muted">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </Card>
      <div className={CARD}>
        <ConfigTransferSection
          importOnly
          settings={settings}
          onChange={(patch) => void onChange(patch).catch(() => undefined)}
          switchClass={SWITCH}
          thumbClass={THUMB}
        />
      </div>
    </>
  )
}

// ---- 2. Aparência ----

function LookStep({
  settings,
  save,
  terminal,
  onOpenThemes,
}: {
  settings: Settings
  save: (patch: Partial<Settings>) => void
  terminal: ITheme
  onOpenThemes: () => void
}) {
  const quick = [
    { id: SYSTEM_THEME, label: 'Sistema' },
    { id: DEFAULT_LIGHT.id, label: 'Claro' },
    { id: DEFAULT_DARK.id, label: 'Escuro' },
  ]
  const isQuick = quick.some((q) => q.id === settings.theme)
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] md:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        <Card title="Tema">
          <SegmentedControl
            aria-label="Tema"
            value={isQuick ? settings.theme : null}
            onValueChange={(v) => v && save({ theme: v as string })}
            className={segmented}
          >
            <SegmentedControlIndicator className={`${segmentIndicator} ${isQuick ? '' : 'opacity-0'}`} />
            {quick.map((q) => (
              <SegmentedControlItem key={q.id} value={q.id} className={segmentItem}>
                {q.label}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
          <div className="flex items-center gap-3 text-[13px]">
            {!isQuick && (
              <span className="min-w-0 flex-1 truncate" title={findTheme(settings.theme)?.name}>
                {findTheme(settings.theme)?.name ?? settings.theme}
              </span>
            )}
            <Button
              className={`${actionButton} ${isQuick ? '-ml-2.25' : ''} flex-none text-[12.5px] text-text`}
              onClick={onOpenThemes}
            >
              {isQuick ? 'Ver os outros 240 temas' : 'Trocar'}
              <ChevronRight size={13} className="flex-none" />
            </Button>
          </div>
        </Card>
        <div className={CARD}>
          <FontSettingsSection settings={settings} onChange={save} inputClass={INPUT} />
        </div>
      </div>
      <div className="md:sticky md:top-0">
        <Preview settings={settings} terminal={terminal} />
      </div>
    </div>
  )
}

/** Terminal de mentira nas cores e na fonte escolhidas. */
function Preview({ settings, terminal }: { settings: Settings; terminal: ITheme }) {
  const c = (k: keyof ITheme, fallback: string) => (terminal[k] as string | undefined) ?? fallback
  const fg = c('foreground', 'var(--text)')
  return (
    <figure className="m-0 flex flex-col gap-1.5">
      <div
        className="overflow-hidden rounded-xl border border-hairline shadow-tab"
        style={{ background: c('background', 'var(--bg)') }}
        aria-hidden
      >
        <div className="flex items-center gap-1.5 border-b border-hairline px-3 py-2">
          <ModeIcon mode="pwsh" size={12} />
          <span className="text-[11.5px] text-muted">PowerShell 7</span>
        </div>
        <pre
          className="m-0 overflow-hidden px-3.5 py-3 whitespace-pre"
          style={{ fontFamily: settings.fontFamily, fontSize: settings.fontSize, lineHeight: 1.45, color: fg }}
        >
          <span style={{ color: c('blue', fg) }}>D:\projetos\loja</span>{' '}
          <span style={{ color: c('magenta', fg) }}>main</span>
          {'\n'}
          <span style={{ color: c('green', fg) }}>❯</span> bun test{'\n'}
          <span style={{ color: c('green', fg) }}>✓</span> carrinho soma os itens{' '}
          <span style={{ color: c('brightBlack', fg) }}>[2ms]</span>
          {'\n'}
          <span style={{ color: c('red', fg) }}>✗</span> frete grátis acima de 200{'\n'}
          <span style={{ color: c('yellow', fg) }}> esperado 0, veio 19,90</span>
          {'\n'}
          <span style={{ color: c('cyan', fg) }}> 1 falhou</span> · 41 passaram{'\n'}
          <span style={{ color: c('green', fg) }}>❯</span> <span style={{ background: c('cursor', fg) }}> </span>
        </pre>
      </div>
      <figcaption className="text-[11.5px] text-muted">Prévia: muda junto com as escolhas.</figcaption>
    </figure>
  )
}

// ---- 3. Shell e pasta ----

function TerminalStep({ settings, save }: { settings: Settings; save: (patch: Partial<Settings>) => void }) {
  // null enquanto procura (o `wsl -l` pode demorar).
  const [shells, setShells] = useState<ShellInfo[] | null>(null)
  const [cwd, setCwd] = useState(settings.defaultCwd)
  useEffect(() => {
    ipc
      .shellList()
      .then(setShells)
      .catch(() => setShells([]))
  }, [])
  useEffect(() => setCwd(settings.defaultCwd), [settings.defaultCwd])

  const commitCwd = (value: string) => {
    const v = value.trim()
    setCwd(v)
    if (v !== settings.defaultCwd) save({ defaultCwd: v })
  }
  const options: { id: string; label: string; family: ShellInfo['family']; note?: string }[] = [
    { id: 'auto', label: 'Automático', family: 'pwsh', note: 'PowerShell 7, ou o Windows PowerShell se não houver' },
    ...(shells ?? []),
  ]

  return (
    <>
      <Card title="Shell das abas novas">
        <div
          role="radiogroup"
          aria-label="Shell das abas novas"
          aria-busy={shells == null || undefined}
          className="flex flex-col gap-1.5"
        >
          {options.map((o) => {
            const checked = settings.defaultShell === o.id
            return (
              // biome-ignore lint/a11y/useSemanticElements: linha inteira clicável com ícone e nota.
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={checked}
                className={OPTION}
                onClick={() => !checked && save({ defaultShell: o.id })}
              >
                <ModeIcon mode={o.family} size={15} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{o.label}</span>
                  {o.note && <span className="truncate text-[11.5px] text-muted">{o.note}</span>}
                </span>
                <Check size={14} aria-hidden className={`flex-none text-accent ${checked ? '' : 'invisible'}`} />
              </button>
            )
          })}
          {shells == null && <SkeletonRows rows={3} icon label="Procurando shells" />}
        </div>
        <p className={DESCRIPTION}>
          No cmd não há blocos por comando. No WSL a linha de contexto mostra só a pasta. A aba do Claude Code sempre
          usa o PowerShell.
        </p>
      </Card>
      <Card title="Pasta inicial">
        <Field className="flex flex-col gap-1.5 text-[13px]">
          <FieldLabel className="sr-only">Pasta inicial</FieldLabel>
          <div className="flex gap-2">
            <Input
              className={`${INPUT} min-w-0 flex-1`}
              placeholder="Pasta do usuário"
              value={cwd}
              title={cwd || undefined}
              onChange={(e) => setCwd(e.currentTarget.value)}
              onBlur={(e) => commitCwd(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                e.currentTarget.blur()
              }}
            />
            <Button
              className={`${actionButton} flex-none text-[12.5px] text-text`}
              onClick={() =>
                void pickFolder('Pasta inicial das abas novas', cwd || null).then((p) => p && commitCwd(p))
              }
            >
              <FolderOpen size={14} aria-hidden /> Escolher…
            </Button>
          </div>
          <FieldDescription className={DESCRIPTION}>Vazio usa a pasta do usuário.</FieldDescription>
        </Field>
      </Card>
    </>
  )
}

// ---- 4. Perfis ----

function ProfilesStep({ settings, save }: { settings: Settings; save: (patch: Partial<Settings>) => void }) {
  const profiles = settings.profiles
  const set = (list: Profile[]) => save({ profiles: list })
  const update = (id: string, patch: Partial<Profile>) =>
    set(profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)))

  return (
    <Card>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {profiles.map((p) => (
          <ProfileRow
            key={p.id}
            profile={p}
            canDelete={profiles.length > 1}
            onChange={(patch) => update(p.id, patch)}
            onDelete={() => set(profiles.filter((x) => x.id !== p.id))}
          />
        ))}
      </ul>
      <div className="flex items-center justify-between gap-3">
        <Button
          className={`${actionButton} text-[12.5px] text-text`}
          disabled={profiles.length >= MAX_PROFILES}
          onClick={() => set([...profiles, createProfile(profiles)])}
        >
          <Plus size={14} aria-hidden /> Adicionar perfil
        </Button>
        <span className="text-[11.5px] text-muted tabular-nums">
          {profiles.length} de {MAX_PROFILES}
        </span>
      </div>
    </Card>
  )
}

function ProfileRow({
  profile,
  canDelete,
  onChange,
  onDelete,
}: {
  profile: Profile
  canDelete: boolean
  onChange: (patch: Partial<Profile>) => void
  onDelete: () => void
}) {
  const [name, setName] = useState(profile.name)
  const [cwd, setCwd] = useState(profile.cwd)
  useEffect(() => setName(profile.name), [profile.name])
  useEffect(() => setCwd(profile.cwd), [profile.cwd])

  // O Rust descarta perfil sem nome; vazio volta ao nome anterior.
  const commitName = () => {
    const v = name.trim().slice(0, 30)
    if (v && v !== profile.name) onChange({ name: v })
    else setName(profile.name)
  }
  const commitCwd = (value: string) => {
    const v = value.trim()
    setCwd(v)
    if (v !== profile.cwd) onChange({ cwd: v })
  }
  const enterBlurs = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    e.currentTarget.blur()
  }

  return (
    <li
      className="flex flex-col gap-2 rounded-lg border border-hairline p-3"
      style={{ borderLeftColor: profileColorCss(profile.color), borderLeftWidth: 3 }}
    >
      <div className="flex items-center gap-2">
        <Input
          aria-label="Nome do perfil"
          className={`${INPUT} min-w-0 flex-1 text-[13px]`}
          maxLength={30}
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          onBlur={commitName}
          onKeyDown={enterBlurs}
        />
        <Button
          className={`${actionButton} flex-none`}
          aria-label={`Excluir o perfil ${profile.name}`}
          title={canDelete ? 'Excluir' : 'Precisa ficar pelo menos um perfil'}
          disabled={!canDelete}
          onClick={onDelete}
        >
          <Trash2 size={14} aria-hidden />
        </Button>
      </div>
      <div role="radiogroup" aria-label={`Cor do perfil ${profile.name}`} className="flex flex-wrap items-center gap-1">
        {PROFILE_COLORS.map((tone) => {
          const checked = profile.color === tone
          return (
            // biome-ignore lint/a11y/useSemanticElements: bolinha de cor; um <input type=radio> não desenha isso.
            <button
              key={tone}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={TONE_LABELS[tone]}
              title={TONE_LABELS[tone]}
              onClick={() => !checked && onChange({ color: tone })}
              className="grid size-6 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent aria-checked:ring-2 aria-checked:ring-text/70"
            >
              <span className="size-3.5 rounded-full" style={{ background: profileColorCss(tone) }} />
            </button>
          )
        })}
      </div>
      <div className="flex gap-2">
        <Input
          aria-label={`Pasta inicial do perfil ${profile.name}`}
          className={`${INPUT} min-w-0 flex-1 text-[12.5px]`}
          placeholder="Pasta inicial (vazio = a do passo anterior)"
          value={cwd}
          title={cwd || undefined}
          onChange={(e) => setCwd(e.currentTarget.value)}
          onBlur={(e) => commitCwd(e.currentTarget.value)}
          onKeyDown={enterBlurs}
        />
        <Button
          className={`${actionButton} flex-none text-[12.5px] text-text`}
          aria-label={`Escolher a pasta do perfil ${profile.name}`}
          onClick={() =>
            void pickFolder(`Pasta inicial do perfil ${profile.name}`, cwd || null).then((p) => p && commitCwd(p))
          }
        >
          <FolderOpen size={14} aria-hidden />
        </Button>
      </div>
    </li>
  )
}

// ---- 5. Claude e sistema ----

function SystemStep({ settings, save }: { settings: Settings; save: (patch: Partial<Settings>) => void }) {
  // null enquanto procura o executável do Claude Code.
  const [claude, setClaude] = useState<boolean | null>(null)
  useEffect(() => {
    ipc
      .claudeInstalled()
      .then(setClaude)
      .catch(() => setClaude(true))
  }, [])
  const missing = claude === false

  return (
    <>
      <Card title="Ao abrir">
        <Toggle
          label="Abrir já no Claude Code"
          description={
            missing
              ? 'Claude Code não encontrado neste computador. Instale e ligue depois em Configurações › Geral.'
              : 'A primeira aba roda o Claude Code em vez do shell.'
          }
          checked={settings.startWithClaude && !missing}
          disabled={claude !== true}
          onChange={(startWithClaude) => save({ startWithClaude })}
        />
        <Toggle
          label="Reabrir as abas, grupos e divisões da última vez"
          checked={settings.restoreSession}
          onChange={(restoreSession) => save({ restoreSession })}
        />
      </Card>
      <div className={CARD}>
        <SystemSettingsSection
          settings={settings}
          onChange={save}
          switchClass={SWITCH}
          thumbClass={THUMB}
          inputClass={INPUT}
        />
      </div>
    </>
  )
}

/** Tab e Shift+Tab dão a volta dentro do assistente, sem cair na lateral ou na barra de título. */
function trapTab(e: KeyboardEvent<HTMLElement>, root: HTMLElement | null) {
  if (!root) return
  const items = Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), [tabindex="0"]',
    ),
  ).filter((el) => el.offsetParent !== null && !el.closest('[aria-hidden="true"]'))
  const first = items[0]
  const lastItem = items[items.length - 1]
  if (!first || !lastItem) return
  if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
    e.preventDefault()
    lastItem.focus()
  } else if (!e.shiftKey && document.activeElement === lastItem) {
    e.preventDefault()
    first.focus()
  }
}
