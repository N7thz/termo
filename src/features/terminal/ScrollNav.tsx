import { Button } from '@ui-sdk/react/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import { ArrowDownToLine, ChevronDown, ChevronUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { actionButton, tooltip } from '../../lib/ui'

/**
 * Botões no canto do terminal: prompt anterior/próximo e ir ao fim. Aparecem com a saída rolada para cima ou com
 * o mouse sobre o terminal (o pai é `group/term`).
 */
export function ScrollNav({
  scrolledUp,
  onPrompt,
  onBottom,
}: {
  scrolledUp: boolean
  onPrompt: (dir: 'prev' | 'next') => void
  onBottom: () => void
}) {
  return (
    <div
      className={`absolute right-4 bottom-5 z-10 flex flex-col rounded-[9px] border border-hairline bg-material-thick p-0.5 shadow-pop backdrop-blur-[28px] [transition:opacity_140ms_ease-out] reduced-transparency:bg-surface reduced-transparency:backdrop-blur-none motion-reduce:transition-none ${
        scrolledUp
          ? 'opacity-100'
          : 'pointer-events-none opacity-0 group-hover/term:pointer-events-auto group-hover/term:opacity-100'
      }`}
    >
      <NavButton label="Prompt anterior" onClick={() => onPrompt('prev')}>
        <ChevronUp size={15} />
      </NavButton>
      <NavButton label="Próximo prompt" onClick={() => onPrompt('next')}>
        <ChevronDown size={15} />
      </NavButton>
      {scrolledUp && (
        <NavButton label="Ir ao fim" onClick={onBottom}>
          <ArrowDownToLine size={15} />
        </NavButton>
      )}
    </div>
  )
}

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button className={actionButton} aria-label={label} onClick={onClick} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent className={tooltip} side="left" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
