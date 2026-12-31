import { Button } from '@ui-sdk/react/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import { ShieldAlert } from 'lucide-react'
import type { ComponentProps } from 'react'
import { actionButton, titleLabel, tooltip } from '../../lib/ui'
import type { Profile, Settings } from '../../shared/types'
import { CommandCenter } from '../palette/CommandCenter'
import { profileColorCss } from '../profiles/profiles'
import { TopTabStrip } from '../tabs/TopTabStrip'
import { GitDiff } from '../workspace/GitDiff'
import { TitleBarActions } from './TitleBarActions'
import { TitleBarStatus } from './TitleBarStatus'
import { WindowControls } from './WindowControls'

interface Props {
  /** Termo rodando como administrador: mostra o selo. */
  elevated: boolean
  layout: Settings['layout']
  profile: Profile
  /** Vai para o perfil seguinte (o botão de perfil, sem a lateral). */
  onNextProfile: () => void
  tabStrip: Omit<ComponentProps<typeof TopTabStrip>, 'hidden'>
  /** O campo do centro (só aparece com a lateral). */
  commandCenter: ComponentProps<typeof CommandCenter>
  git: ComponentProps<typeof GitDiff>['git'] | null | undefined
  diffColors: ComponentProps<typeof GitDiff>['colors']
  onToggleReview: () => void
  status: ComponentProps<typeof TitleBarStatus>
  actions: Omit<ComponentProps<typeof TitleBarActions>, 'sidebar'>
}

/** Sem a barra nativa: esta é a barra de título. Arrasta pelo fundo e pelo espaço vazio; duplo clique maximiza. */
export function TitleBar({ elevated, layout, profile, ...p }: Props) {
  return (
    <header
      data-tauri-drag-region
      className="@container/titlebar relative z-5 flex h-10 flex-none items-center gap-2 px-2 select-none"
    >
      {elevated && (
        <span
          data-tauri-drag-region
          role="img"
          aria-label="Termo como administrador"
          title="Termo como administrador: tudo o que roda nas abas tem acesso total ao Windows"
          className="flex h-6 flex-none items-center gap-1.5 rounded-[7px] border border-(--tone-yellow,var(--text)) bg-[color-mix(in_srgb,var(--tone-yellow,var(--text))_14%,transparent)] px-2 text-[12px] font-[600] text-text"
        >
          <ShieldAlert size={13} className="pointer-events-none text-(--tone-yellow,var(--text))" />
          <span className={`${titleLabel} pointer-events-none`}>Administrador</span>
        </span>
      )}
      {!layout.sidebar && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                className={`${actionButton} flex-none gap-1.5 text-[12px] font-[600] text-text`}
                aria-label={`Perfil ${profile.name}: trocar`}
                onClick={p.onNextProfile}
              />
            }
          >
            <span className="size-2 rounded-full" style={{ background: profileColorCss(profile.color) }} />
            <span className={titleLabel}>{profile.name}</span>
          </TooltipTrigger>
          <TooltipContent className={tooltip} sideOffset={6}>
            Trocar de perfil
          </TooltipContent>
        </Tooltip>
      )}
      <TopTabStrip hidden={layout.sidebar} {...p.tabStrip} />
      <span data-tauri-drag-region className="flex-1 self-stretch" />
      {/* Com as abas na barra (sem a lateral), o centro é delas: o campo só aparece com a lateral. */}
      {layout.sidebar && (
        <>
          <CommandCenter {...p.commandCenter} />
          <span data-tauri-drag-region className="flex-1 self-stretch" />
        </>
      )}
      {/* O diff da aba ativa fica na barra de status; o selo do topo só aparece sem ela. */}
      {layout.diffBadge && !layout.statusBar && p.git && (
        <Button
          className="rounded-md hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
          aria-label="Abrir a revisão de código"
          title="Revisão de código (Ctrl+Shift+G)"
          onClick={p.onToggleReview}
        >
          <GitDiff git={p.git} colors={p.diffColors} className="px-1" />
        </Button>
      )}
      {/* Status primeiro (sessões, uso do Claude, atualização), separado das ações por um fio. */}
      <TitleBarStatus {...p.status} />
      <span aria-hidden className="mx-1 h-4 w-px flex-none bg-hairline" />
      <TitleBarActions sidebar={layout.sidebar} {...p.actions} />
      <WindowControls />
    </header>
  )
}
