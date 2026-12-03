import { Button } from '@ui-sdk/react/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import { Settings2 } from 'lucide-react'
import { actionButton, tooltip } from '../../lib/ui'

/** Botão da barra de título que abre e fecha a tela de configurações. */
export function SettingsButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            className={actionButton}
            aria-label="Configurações"
            aria-pressed={open}
            data-open={open ? '' : undefined}
            onClick={onToggle}
          />
        }
      >
        <Settings2 size={15} />
      </TooltipTrigger>
      <TooltipContent className={tooltip} sideOffset={6}>
        Configurações
      </TooltipContent>
    </Tooltip>
  )
}
