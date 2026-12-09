import { Button } from '@ui-sdk/react/button'
import { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger } from '@ui-sdk/react/tooltip'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { actionButton, tooltip, tooltipKbd } from '../../lib/ui'
import { keysFor } from '../tabs/shortcuts'

interface Props {
  /** Nome do projeto da aba ativa; `null` sem pasta. */
  project: string | null
  open: boolean
  onOpen: () => void
  onBack: (() => void) | null
  onForward: (() => void) | null
}

const arrow = `${actionButton} flex-none disabled:pointer-events-none disabled:opacity-35`

/**
 * Centro da barra de título (como o do VS Code): voltar/avançar entre as abas ativadas e um campo com o projeto da
 * aba ativa que abre a busca geral.
 */
export function CommandCenter({ project, open, onOpen, onBack, onForward }: Props) {
  return (
    <div className="flex min-w-0 flex-[0_1_520px] items-center gap-1">
      <Button className={arrow} aria-label="Voltar à aba anterior" disabled={!onBack} onClick={() => onBack?.()}>
        <ArrowLeft size={15} />
      </Button>
      <Button
        className={arrow}
        aria-label="Avançar para a aba seguinte"
        disabled={!onForward}
        onClick={() => onForward?.()}
      >
        <ArrowRight size={15} />
      </Button>
      <Tooltip shortcut={keysFor('palette')}>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={onOpen}
              className="ml-1 flex h-7 min-w-[120px] flex-1 cursor-pointer items-center rounded-[7px] border border-border bg-surface/60 px-2.5 text-left text-[12.5px] text-muted [transition:background-color_140ms_ease-out,border-color_140ms_ease-out] hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-expanded:border-accent aria-expanded:text-text reduced-transparency:bg-surface motion-reduce:transition-none"
            />
          }
        >
          <span className="truncate">{project ?? 'Buscar abas, pastas e arquivos'}</span>
        </TooltipTrigger>
        <TooltipContent className={tooltip} sideOffset={6}>
          Busca geral: abas, pastas e arquivos <TooltipShortcut className={tooltipKbd} />
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
