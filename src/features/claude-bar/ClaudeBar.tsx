import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/react/menu'
import type { ITheme } from '@xterm/xterm'
import {
  Check,
  ChevronDown,
  ChevronRight,
  File as FileIcon,
  Folder,
  FolderPlus,
  Gauge,
  Mic,
  MonitorSmartphone,
  Paperclip,
  ShieldCheck,
  Slash,
  Sparkles,
} from 'lucide-react'
import { type CSSProperties, useEffect, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { menuContent, menuItem, menuSeparator } from '../../lib/ui'
import { useDocumentVisible } from '../../lib/useDocumentVisible'
import type { GitInfo } from '../../shared/types'
import { ClawdStage, hasScene } from '../agent-status/ClawdStage'
import { GitBranch } from '../workspace/GitDiff'
import {
  ATTACH_FILTERS,
  attachmentText,
  belowDefault,
  type ClaudeLine,
  contextInfo,
  defaultEffort,
  EFFORT_LABEL,
  EFFORTS,
  formatCost,
  isBusy,
  isEffort,
  MODELS,
  modelAlias,
  modelLabel,
  PERMISSION_LABEL,
  QUICK_COMMANDS,
  REMOTE_CONTROL,
  SHIFT_TAB,
  type SlashCommand,
  VOICE_MODES,
} from './claude'
import { useBarCollapsed } from './useBarCollapsed'
import { useRecentCommands } from './useRecentCommands'

const POLL_MS = 3000
const groupLabel = 'px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-[0.04em] text-muted uppercase'
const chip =
  'inline-flex h-[1.7em] min-w-0 flex-none items-center gap-1 rounded-[6px] border border-border bg-surface/60 px-1.5 [transition:background-color_140ms_ease-out,scale_300ms_var(--spring)] hover:bg-surface-hover active:scale-[0.96] active:duration-50 data-open:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-50 motion-reduce:active:scale-100'

interface Props {
  /** Id do pty da aba (a linha de status é por sessão). */
  ptyId: number | null
  /** Estado do Claude vindo dos hooks: ocupado, os comandos esperam. */
  agentState: string | null
  /** Pasta da aba, enquanto o Claude ainda não mandou a dele. */
  cwd: string | null
  git: GitInfo | null
  theme: ITheme
  fontFamily: string
  fontSize: number
  /** Aba visível: só então a barra lê a linha de status. */
  visible: boolean
  /** Manda bytes ao Claude como se fossem digitados (Shift+Tab). */
  onKeys: (data: string) => void
  /** Digita um comando de barra no Claude e aperta Enter. */
  onCommand: (command: string) => void
}

/**
 * Barra da aba do Claude Code, no lugar da linha de contexto do shell: modelo e esforço (trocam com `/model`
 * e `/effort`), modo de permissão (o Shift+Tab do Claude), comandos rápidos, pasta, branch e o uso da sessão
 * (contexto e custo), lidos da linha de status que o Claude Code manda a cada resposta. Sem espaço, quebra em mais
 * linhas em vez de cortar: nada some, só recolhido.
 */
export function ClaudeBar({
  ptyId,
  agentState,
  cwd,
  git,
  theme,
  fontFamily,
  fontSize,
  visible,
  onKeys,
  onCommand,
}: Props) {
  const [line, setLine] = useState<ClaudeLine | null>(null)
  const [collapsed, setCollapsed] = useBarCollapsed()
  const [recent, addRecent] = useRecentCommands()
  const [custom, setCustom] = useState<SlashCommand[]>([])

  const windowShown = useDocumentVisible()
  useEffect(() => {
    if (ptyId == null || !visible || !windowShown) return
    let alive = true
    const load = () =>
      ipc
        .claudeLine(ptyId)
        .then((l) => alive && setLine((cur) => (JSON.stringify(cur) === JSON.stringify(l) ? cur : l)))
        .catch(() => {})
    void load()
    const timer = window.setInterval(load, POLL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [ptyId, visible, windowShown])

  // Um pouco depois de cada mudança de estado (resposta terminou), relê para pegar o modelo/uso novos.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `agentState` só dispara a releitura
  useEffect(() => {
    if (ptyId == null || !visible) return
    const timer = window.setTimeout(() => void ipc.claudeLine(ptyId).then(setLine, () => {}), 600)
    return () => window.clearTimeout(timer)
  }, [agentState, ptyId, visible])

  const busy = isBusy(agentState)
  const waitTitle = busy ? 'Espere o Claude terminar a resposta' : undefined
  const currentModel = modelAlias(line)
  const effort = isEffort(line?.effort) ? line.effort : null
  const modelDefault = defaultEffort(line?.modelId)
  const lowEffort = belowDefault(effort, modelDefault)
  const effortTitle = lowEffort
    ? `Esforço abaixo do padrão do modelo (${EFFORT_LABEL[modelDefault as keyof typeof EFFORT_LABEL]}). Se o Claude pulou arquivos, testes ou revisão, suba o esforço.`
    : 'Nível de esforço (/effort). O guia recomenda o padrão do modelo na maior parte do tempo.'
  const permission = line?.permissionMode ? (PERMISSION_LABEL[line.permissionMode] ?? line.permissionMode) : null
  const context = contextInfo(line?.contextPct ?? null)
  const cost = formatCost(line?.costUsd ?? null)
  const dir = line?.cwd || cwd
  const tone = (key: keyof ITheme) => (typeof theme[key] === 'string' ? (theme[key] as string) : 'var(--accent)')
  const contextColor = context
    ? context.tone === 'full'
      ? tone('red')
      : context.tone === 'warn'
        ? tone('yellow')
        : tone('green')
    : undefined
  // Comandos do menu: os rápidos, os da conta/projeto e os recentes, com o texto de cada um para a seção Recentes.
  const known = new Map<string, { label: string; hint: string }>([
    ...QUICK_COMMANDS.map((c) => [c.command, { label: c.label, hint: c.hint }] as const),
    ...custom.map(
      (c) => [c.command, { label: c.description || c.command, hint: c.project ? 'do projeto' : 'da conta' }] as const,
    ),
  ])
  const run = (command: string) => {
    addRecent(command)
    onCommand(command)
  }
  const commandItem = (command: string, label: string, hint: string) => (
    <MenuItem key={command} className={menuItem} onSelect={() => run(command)}>
      <span className="w-24 flex-none truncate font-mono text-[12px] text-accent">{command}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{label}</span>
        {hint && <span className="truncate text-[11px] text-muted">{hint}</span>}
      </span>
    </MenuItem>
  )
  const menuProps = { side: 'top' as const, align: 'start' as const, sideOffset: 6, collisionPadding: 8 }

  /**
   * Anexos: seletor do Windows com vários itens; cada um entra na caixa do Claude como `@menção` (sem Enter),
   * que é como o Claude Code anexa arquivos: imagens e PDF ele abre como tal, o resto lê como texto.
   */
  const attach = async (folders: boolean) => {
    const picked = await openDialog({
      multiple: true,
      directory: folders,
      defaultPath: dir ?? undefined,
      title: folders ? 'Anexar pastas ao Claude' : 'Anexar arquivos ao Claude',
      filters: folders ? undefined : ATTACH_FILTERS,
    }).catch(() => null)
    const paths = Array.isArray(picked) ? picked : typeof picked === 'string' ? [picked] : []
    const text = attachmentText(paths, dir)
    if (text) onKeys(text)
  }

  return (
    <div
      className="flex min-w-0 flex-none flex-wrap items-center gap-x-1.5 gap-y-1 pt-2 select-none"
      style={{ fontFamily, fontSize: Math.round(fontSize * 0.86), '--ctx-branch': tone('green') } as CSSProperties}
      role="toolbar"
      aria-label="Opções do Claude"
    >
      <button
        type="button"
        className={`${chip} text-text`}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Mostrar as opções do Claude' : 'Recolher as opções do Claude'}
        title={collapsed ? 'Mostrar as opções do Claude' : 'Recolher as opções do Claude'}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? (
          <>
            <ChevronRight aria-hidden size={12} className="flex-none opacity-60" />
            <Sparkles aria-hidden size={12} className="flex-none text-claude" />
            <span className="truncate">{modelLabel(line)}</span>
            {effort && <span className="truncate text-muted">· {EFFORT_LABEL[effort]}</span>}
            {permission && <span className="truncate text-muted">· {permission}</span>}
          </>
        ) : (
          <ChevronDown aria-hidden size={12} className="flex-none opacity-60" />
        )}
      </button>
      {!collapsed && (
        <>
          <Menu>
            <MenuTrigger
              className={`${chip} text-text`}
              disabled={busy}
              title={waitTitle ?? 'Trocar o modelo (/model)'}
            >
              <Sparkles aria-hidden size={12} className="flex-none text-claude" />
              <span className="truncate">{modelLabel(line)}</span>
              {line?.fastMode && <span className="text-muted">rápido</span>}
              <ChevronDown aria-hidden size={12} className="flex-none opacity-60" />
            </MenuTrigger>
            <MenuContent className={menuContent} {...menuProps} aria-label="Modelos">
              <MenuGroup>
                <MenuGroupLabel className={groupLabel}>Modelo</MenuGroupLabel>
                {MODELS.map((m) => (
                  <MenuItem key={m.alias} className={menuItem} onSelect={() => onCommand(`/model ${m.alias}`)}>
                    <span className="grid size-3.5 flex-none place-items-center">
                      {currentModel === m.alias && <Check aria-hidden size={13} className="text-accent" />}
                    </span>
                    <span className="flex-1">{m.label}</span>
                    {m.hint && <span className="text-[11px] text-muted">{m.hint}</span>}
                  </MenuItem>
                ))}
              </MenuGroup>
            </MenuContent>
          </Menu>

          <Menu>
            <MenuTrigger className={`${chip} text-text`} disabled={busy} title={waitTitle ?? effortTitle}>
              <Gauge
                aria-hidden
                size={12}
                className="flex-none text-muted"
                style={lowEffort ? { color: tone('yellow') } : undefined}
              />
              <span className="truncate">{effort ? `esforço ${EFFORT_LABEL[effort]}` : 'Esforço'}</span>
              {lowEffort && <span className="sr-only">, abaixo do padrão do modelo</span>}
              <ChevronDown aria-hidden size={12} className="flex-none opacity-60" />
            </MenuTrigger>
            <MenuContent className={menuContent} {...menuProps} aria-label="Esforço">
              <MenuGroup>
                <MenuGroupLabel className={groupLabel}>Esforço</MenuGroupLabel>
                {/* `/effort auto` limpa o nível salvo para o modelo: volta ao padrão dele. */}
                <MenuItem className={menuItem} onSelect={() => onCommand('/effort auto')}>
                  <span className="grid size-3.5 flex-none place-items-center" />
                  <span className="flex-1">Padrão do modelo</span>
                  <span className="text-[11px] text-muted">
                    {modelDefault ? `${EFFORT_LABEL[modelDefault]} · recomendado` : 'recomendado'}
                  </span>
                </MenuItem>
                {EFFORTS.map((e) => (
                  <MenuItem key={e} className={menuItem} onSelect={() => onCommand(`/effort ${e}`)}>
                    <span className="grid size-3.5 flex-none place-items-center">
                      {effort === e && <Check aria-hidden size={13} className="text-accent" />}
                    </span>
                    <span className="flex-1">{EFFORT_LABEL[e]}</span>
                    {e === modelDefault && <span className="text-[11px] text-muted">padrão</span>}
                    <span className="font-mono text-[11px] text-muted">{e}</span>
                  </MenuItem>
                ))}
              </MenuGroup>
            </MenuContent>
          </Menu>

          <button
            type="button"
            className={`${chip} text-text`}
            disabled={busy}
            title={
              waitTitle ?? 'Alternar o modo de permissão (Shift+Tab): pede permissão → aceita edições → modo plano'
            }
            onClick={() => onKeys(SHIFT_TAB)}
          >
            <ShieldCheck aria-hidden size={12} className="flex-none text-muted" />
            <span className="truncate">{permission ?? 'Permissões'}</span>
          </button>

          <Menu
            onOpenChange={(open) =>
              open && ptyId != null && void ipc.claudeCommands(ptyId, dir).then(setCustom, () => setCustom([]))
            }
          >
            <MenuTrigger className={`${chip} text-text`} disabled={busy} title={waitTitle ?? 'Comandos do Claude'}>
              <Slash aria-hidden size={12} className="flex-none text-muted" />
              <span>Comandos</span>
              <ChevronDown aria-hidden size={12} className="flex-none opacity-60" />
            </MenuTrigger>
            <MenuContent
              className={`${menuContent} max-h-[min(480px,70vh)] max-w-[min(380px,90vw)] overflow-y-auto`}
              {...menuProps}
              aria-label="Comandos do Claude"
            >
              {recent.length > 0 && (
                <>
                  <MenuGroup>
                    <MenuGroupLabel className={groupLabel}>Recentes</MenuGroupLabel>
                    {recent.map((c) => commandItem(c, known.get(c)?.label ?? c, known.get(c)?.hint ?? ''))}
                  </MenuGroup>
                  <MenuSeparator className={menuSeparator} />
                </>
              )}
              <MenuGroup>
                <MenuGroupLabel className={groupLabel}>Rápidos</MenuGroupLabel>
                {QUICK_COMMANDS.map((c) => commandItem(c.command, c.label, c.hint))}
              </MenuGroup>
              {custom.length > 0 && (
                <>
                  <MenuSeparator className={menuSeparator} />
                  <MenuGroup>
                    <MenuGroupLabel className={groupLabel}>Da conta e do projeto</MenuGroupLabel>
                    {custom.map((c) =>
                      commandItem(
                        c.command,
                        known.get(c.command)?.label ?? c.command,
                        known.get(c.command)?.hint ?? '',
                      ),
                    )}
                  </MenuGroup>
                </>
              )}
            </MenuContent>
          </Menu>

          <Menu>
            <MenuTrigger
              className={`${chip} text-text`}
              disabled={busy}
              title={waitTitle ?? 'Ditado por voz (/voice): fale em vez de digitar'}
            >
              <Mic aria-hidden size={12} className="flex-none text-muted" />
              <span>Voz</span>
              <ChevronDown aria-hidden size={12} className="flex-none opacity-60" />
            </MenuTrigger>
            <MenuContent className={menuContent} {...menuProps} aria-label="Ditado por voz">
              <MenuGroup>
                <MenuGroupLabel className={groupLabel}>Voz</MenuGroupLabel>
                {VOICE_MODES.map((v) => (
                  <MenuItem key={v.arg} className={menuItem} onSelect={() => onCommand(`/voice ${v.arg}`)}>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span>{v.label}</span>
                      <span className="text-[11px] text-muted">{v.hint}</span>
                    </span>
                    <span className="font-mono text-[11px] text-muted">{v.arg}</span>
                  </MenuItem>
                ))}
              </MenuGroup>
            </MenuContent>
          </Menu>

          <button
            type="button"
            className={`${chip} text-text`}
            disabled={busy}
            title={
              waitTitle ??
              'Remote Control (/remote-control): continue esta sessão no celular ou no claude.ai/code. Clique de novo para desconectar.'
            }
            onClick={() => onCommand(REMOTE_CONTROL)}
          >
            <MonitorSmartphone aria-hidden size={12} className="flex-none text-muted" />
            <span>Remoto</span>
          </button>

          <Menu>
            <MenuTrigger
              className={`${chip} text-text`}
              title="Anexar arquivos ou pastas: entram na mensagem como @menção (imagens, PDF, código, texto…)"
            >
              <Paperclip aria-hidden size={12} className="flex-none text-muted" />
              <span>Anexar</span>
              <ChevronDown aria-hidden size={12} className="flex-none opacity-60" />
            </MenuTrigger>
            <MenuContent className={menuContent} {...menuProps} aria-label="Anexar">
              <MenuItem className={menuItem} onSelect={() => void attach(false)}>
                <FileIcon aria-hidden size={13} className="flex-none text-muted" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>Arquivos…</span>
                  <span className="text-[11px] text-muted">imagens, PDF, código, texto · vários de uma vez</span>
                </span>
              </MenuItem>
              <MenuItem className={menuItem} onSelect={() => void attach(true)}>
                <FolderPlus aria-hidden size={13} className="flex-none text-muted" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>Pastas…</span>
                  <span className="text-[11px] text-muted">o Claude vê o conteúdo da pasta</span>
                </span>
              </MenuItem>
            </MenuContent>
          </Menu>

          {dir && (
            <button
              type="button"
              className={`${chip} max-w-full text-text`}
              title={`${dir}\nClique para abrir no Explorador`}
              onClick={() => void ipc.openFolder(dir).catch(() => {})}
            >
              <Folder aria-hidden size={12} className="flex-none text-muted" />
              <span className="truncate">{dir}</span>
            </button>
          )}
          {git && <GitBranch git={git} className="min-w-0 flex-none px-1 text-(--ctx-branch)" />}
        </>
      )}

      <span className="flex-1" />

      {context && (
        <span
          className="inline-flex flex-none items-center gap-1.5 text-muted tabular-nums"
          title={`${context.label}${line?.contextSize ? ` de ${Math.round(line.contextSize / 1000)} mil tokens` : ''}${context.tone === 'full' ? ' · use /compact' : ''}`}
        >
          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-border" aria-hidden>
            <span
              className="block h-full rounded-full [transition:width_400ms_var(--spring-soft)]"
              style={{ width: `${Math.round(line?.contextPct ?? 0)}%`, background: contextColor }}
            />
          </span>
          {context.label}
        </span>
      )}
      {cost && (
        <span
          className="flex-none text-muted tabular-nums"
          title={`Custo estimado da sessão${line?.linesAdded != null ? ` · +${line.linesAdded} −${line.linesRemoved ?? 0} linhas` : ''}`}
        >
          {cost}
        </span>
      )}
      {/* O Clawd no canto da barra, com uma cena por estado do Claude (pensando, trabalhando...). */}
      {hasScene(agentState) && (
        <span className="-mb-0.5 ml-auto flex flex-none self-end">
          <ClawdStage state={agentState} />
        </span>
      )}
    </div>
  )
}
