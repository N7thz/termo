import { Button } from '@ui-sdk/react/button'
import { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger } from '@ui-sdk/react/tooltip'
import { Plus } from 'lucide-react'
import { actionButton, titleLabel, tooltip, tooltipKbd } from '../../lib/ui'
import type { SessionKind } from '../../shared/types'
import { SettingsButton } from '../settings/SettingsButton'
import { NewShellMenu } from '../shell-profiles/NewShellMenu'
import { ClaudeIcon } from '../tabs/ClaudeIcon'
import { keysFor } from '../tabs/shortcuts'

interface Props {
  /** Com a lateral, abrir aba fica no "Nova aba" dela; o + e o menu de modos só sem a lateral. */
  sidebar: boolean
  defaultShell: string
  /** Pasta da aba ativa, para o menu de modos. */
  cwd?: string | null
  onNew: (kind: SessionKind, opts?: { shellId?: string; cwd?: string }) => void
  settingsOpen: boolean
  onToggleSettings: () => void
}

/** Ações da barra de título: nova aba (sem a lateral), Claude Code e configurações. */
export function TitleBarActions({ sidebar, defaultShell, cwd, onNew, settingsOpen, onToggleSettings }: Props) {
  return (
    <div className="flex flex-none gap-1">
      {!sidebar && (
        <>
          {/* Os atalhos são ligados em actionFor; o shortcut do Tooltip só mostra e anuncia. */}
          <Tooltip shortcut={keysFor('new-shell')}>
            <TooltipTrigger
              render={<Button className={actionButton} aria-label="Nova aba" onClick={() => onNew('shell')} />}
            >
              <Plus size={15} />
            </TooltipTrigger>
            <TooltipContent className={tooltip} sideOffset={6}>
              Nova aba <TooltipShortcut className={tooltipKbd} />
            </TooltipContent>
          </Tooltip>
          <NewShellMenu
            defaultShell={defaultShell}
            onPick={(kind, shellId, dir) => onNew(kind, { shellId, cwd: dir })}
            cwd={cwd}
          />
        </>
      )}
      <Tooltip shortcut={keysFor('new-claude')}>
        <TooltipTrigger
          render={
            <Button
              className={`${actionButton} text-[12px] font-[560] tracking-[0.01em] text-claude`}
              aria-label="Nova aba com Claude Code"
              onClick={() => onNew('claude')}
            />
          }
        >
          <ClaudeIcon size={13} /> <span className={titleLabel}>Claude</span>
        </TooltipTrigger>
        <TooltipContent className={tooltip} sideOffset={6}>
          Nova aba com Claude Code <TooltipShortcut className={tooltipKbd} />
        </TooltipContent>
      </Tooltip>
      <SettingsButton open={settingsOpen} onToggle={onToggleSettings} />
    </div>
  )
}
