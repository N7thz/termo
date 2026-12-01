/** Moldura das telas de arquivo, sobre o terminal: cabeçalho com nome e ações, conteúdo e Esc para fechar. */
import { Button } from '@ui-sdk/react/button'
import { X } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react'
import { iconButton } from '../code-review/styles'

interface Props {
  label: string
  icon: ReactNode
  title: ReactNode
  /** Texto apagado ao lado do título (pasta, tamanho). */
  detail?: string
  actions?: ReactNode
  /** Está à vista: pega o teclado. */
  visible: boolean
  onClose: () => void
  onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void
  children: ReactNode
}

export function Frame({ label, icon, title, detail, actions, visible, onClose, onKeyDown, children }: Props) {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!visible) return
    // Depois do quadro: ao trocar de aba o terminal dela pede o foco antes.
    const frame = requestAnimationFrame(() => {
      const box = ref.current
      if (!box || box.contains(document.activeElement)) return
      ;(box.querySelector<HTMLElement>('[data-autofocus]') ?? box).focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [visible])

  return (
    <section
      ref={ref}
      aria-label={label}
      tabIndex={-1}
      hidden={!visible}
      className={`absolute inset-0 z-10 animate-pop-in flex-col rounded-[10px] bg-bg text-text outline-none motion-reduce:animate-none ${visible ? 'flex' : 'hidden'}`}
      onKeyDown={(e) => {
        onKeyDown?.(e)
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <header className="flex h-10 flex-none items-center gap-1 border-b border-hairline pr-1.5 pl-3">
        <span aria-hidden className="mr-1 flex-none text-muted">
          {icon}
        </span>
        <h2 className="m-0 flex min-w-0 flex-1 items-baseline gap-2 text-[13px] font-semibold">
          <span className="truncate">{title}</span>
          {detail && (
            <span className="truncate text-[11.5px] font-normal text-muted" title={detail}>
              {detail}
            </span>
          )}
        </h2>
        {actions}
        <Button className={iconButton} aria-label="Fechar" title="Fechar (Esc)" onClick={onClose}>
          <X aria-hidden size={14} />
        </Button>
      </header>
      {children}
    </section>
  )
}

/** Aviso no meio da área (arquivo grande, binário, não encontrado). */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-0 flex-1 place-items-center p-6">
      <div className="flex max-w-md flex-col items-center gap-3 text-center text-[13px] text-muted">{children}</div>
    </div>
  )
}
